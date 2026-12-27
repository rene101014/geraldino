import Foundation
import Observation
import Security

struct AppError: LocalizedError {
    let message: String
    var status = 0
    var errorDescription: String? { message }
}

// Sesión de Supabase y llamadas a la API. Los permisos los decide el servidor.
@MainActor @Observable
final class Session {
    enum State {
        case loading, signedOut
        case offline(String)
        case signedIn(Me)
    }

    private struct Tokens: Codable {
        let accessToken: String
        let refreshToken: String
        let expiresAt: Date
    }

    private struct TokenReply: Decodable {
        let access_token: String
        let refresh_token: String
        let expires_in: Double
    }

    private(set) var state = State.loading
    @ObservationIgnored private var tokens: Tokens?
    @ObservationIgnored private var refreshing: Task<Tokens, Error>?

    init() {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-reset") { Keychain.delete() }
        #endif
        tokens = Keychain.read().flatMap { try? JSONDecoder().decode(Tokens.self, from: $0) }
    }

    func start() async {
        guard tokens != nil else {
            state = .signedOut
            return
        }
        state = .loading
        do {
            state = .signedIn(try await get("api/movil/yo"))
        } catch let error as AppError where error.status == 401 {
            signOut()
        } catch {
            state = .offline(error.localizedDescription)
        }
    }

    func signIn(email: String, password: String) async throws {
        let fresh: Tokens
        do {
            fresh = try await requestTokens("password", ["email": email, "password": password])
        } catch let error as AppError where error.status == 400 {
            throw AppError(message: "El correo o la clave no son correctos.")
        }
        store(fresh)
        do {
            state = .signedIn(try await get("api/movil/yo"))
        } catch let error as AppError where error.status == 401 {
            signOut()
            throw AppError(message: "Tu usuario no tiene acceso a la oficina.")
        }
    }

    func signOut() {
        if let token = tokens?.accessToken {
            // Mejor esfuerzo: aunque no haya internet, en el teléfono se cierra.
            var request = authRequest("logout", query: "scope", "local")
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            Task { _ = try? await URLSession.shared.data(for: request) }
        }
        refreshing?.cancel()
        refreshing = nil
        tokens = nil
        Keychain.delete()
        state = .signedOut
        PhotoStore.clear()
    }

    // MARK: - API

    func get<T: Decodable>(_ path: String) async throws -> T {
        try await call(path, method: "GET", body: nil)
    }

    func post<T: Decodable>(_ path: String, _ body: [String: Any]) async throws -> T {
        try await call(path, method: "POST", body: JSONSerialization.data(withJSONObject: body))
    }

    private func call<T: Decodable>(_ path: String, method: String, body: Data?) async throws -> T {
        var request = URLRequest(url: Config.api.appending(path: path))
        request.httpMethod = method
        request.httpBody = body
        request.timeoutInterval = 90
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")

        let (data, status) = try await authorized(request)
        guard (200..<300).contains(status) else {
            let message = (try? JSONDecoder().decode([String: String].self, from: data))?["error"]
            throw AppError(message: message ?? "Algo falló. Intenta de nuevo.", status: status)
        }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw AppError(message: "La respuesta no se entendió. Actualiza la app.")
        }
    }

    private func authorized(_ original: URLRequest) async throws -> (Data, Int) {
        var request = original
        let token = try await validToken()
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let first = try await send(request)
        guard first.1 == 401 else { return first }
        request.setValue("Bearer \(try await validToken(rejected: token))", forHTTPHeaderField: "Authorization")
        return try await send(request)
    }

    // Miniatura de una foto de Drive, al tamaño que haga falta.
    func photo(_ fileId: String, size: Int) async throws -> Data {
        let url = Config.api.appending(path: "api/admin/drive/\(fileId)")
            .appending(queryItems: [URLQueryItem(name: "size", value: String(size))])
        let (data, status) = try await authorized(URLRequest(url: url))
        guard status == 200 else { throw AppError(message: "No se pudo cargar la foto.", status: status) }
        return data
    }

    // Sube una imagen para un correo y devuelve su dirección pública.
    func uploadMailImage(_ jpeg: Data, mail: String) async throws -> String {
        let path = "mailing/\(mail)/\(UUID().uuidString.lowercased()).jpg"
        var request = URLRequest(url: Config.supabase.appending(path: "storage/v1/object/\(path)"))
        request.httpMethod = "POST"
        request.httpBody = jpeg
        request.setValue(Config.supabaseKey, forHTTPHeaderField: "apikey")
        request.setValue("image/jpeg", forHTTPHeaderField: "Content-Type")
        let (_, status) = try await authorized(request)
        guard (200..<300).contains(status) else { throw AppError(message: "No se pudo subir la imagen.", status: status) }
        return Config.supabase.appending(path: "storage/v1/object/public/\(path)").absoluteString
    }

    // Pide un correo a la IA. Tarda uno o dos minutos: el servidor va avisando
    // línea por línea para que la conexión no se cierre.
    func writeMail(_ id: String, text: String, images: [String]) async throws {
        struct Line: Decodable { let type: String; let message: String? }
        var request = URLRequest(url: Config.api.appending(path: "api/admin/mailing/\(id)/chat"))
        request.httpMethod = "POST"
        request.httpBody = try JSONSerialization.data(withJSONObject: ["text": text, "images": images])
        request.timeoutInterval = 300
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(try await validToken())", forHTTPHeaderField: "Authorization")
        do {
            let (bytes, response) = try await URLSession.shared.bytes(for: request)
            let ok = (response as? HTTPURLResponse)?.statusCode == 200
            for try await line in bytes.lines {
                guard ok else {
                    let reply = try? JSONDecoder().decode([String: String].self, from: Data(line.utf8))
                    throw AppError(message: reply?["error"] ?? "Algo falló. Intenta de nuevo.")
                }
                guard let event = try? JSONDecoder().decode(Line.self, from: Data(line.utf8)) else { continue }
                if event.type == "done" { return }
                if event.type == "error" { throw AppError(message: event.message ?? "Algo falló.") }
            }
        } catch is URLError {}
        throw AppError(message: "Se cortó la conexión antes de terminar. Inténtalo otra vez.")
    }

    // MARK: - Tokens

    // Renueva si está por vencer o si el servidor lo rechazó. Varias llamadas a
    // la vez comparten una sola renovación: Supabase invalida el token usado.
    private func validToken(rejected: String? = nil) async throws -> String {
        guard let tokens else { throw AppError(message: "Entra de nuevo.", status: 401) }
        if tokens.accessToken != rejected, tokens.expiresAt > Date.now.addingTimeInterval(60) {
            return tokens.accessToken
        }
        let task = refreshing ?? Task {
            try await requestTokens("refresh_token", ["refresh_token": tokens.refreshToken])
        }
        refreshing = task
        do {
            let fresh = try await task.value
            // Pudo salir de la cuenta mientras se renovaba.
            guard self.tokens != nil else { throw AppError(message: "Entra de nuevo.", status: 401) }
            if refreshing == task {
                refreshing = nil
                store(fresh)
            }
            return fresh.accessToken
        } catch let error as AppError where [400, 401, 403].contains(error.status) {
            if refreshing == task { signOut() }
            throw AppError(message: "Tu sesión venció. Entra de nuevo.", status: 401)
        } catch {
            if refreshing == task { refreshing = nil }
            throw error
        }
    }

    private func requestTokens(_ grant: String, _ body: [String: String]) async throws -> Tokens {
        var request = authRequest("token", query: "grant_type", grant)
        request.httpBody = try JSONEncoder().encode(body)
        let (data, status) = try await send(request)
        guard status == 200 else {
            let message = status == 429
                ? "Demasiados intentos. Espera un momento."
                : "No se pudo entrar. Intenta de nuevo."
            throw AppError(message: message, status: status)
        }
        let reply = try JSONDecoder().decode(TokenReply.self, from: data)
        return Tokens(
            accessToken: reply.access_token,
            refreshToken: reply.refresh_token,
            expiresAt: .now.addingTimeInterval(reply.expires_in)
        )
    }

    private func authRequest(_ path: String, query: String, _ value: String) -> URLRequest {
        let url = Config.supabase
            .appending(path: "auth/v1/\(path)")
            .appending(queryItems: [URLQueryItem(name: query, value: value)])
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue(Config.supabaseKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        return request
    }

    private func send(_ request: URLRequest) async throws -> (Data, Int) {
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        } catch {
            throw AppError(message: "No hay conexión. Revisa tu internet.")
        }
    }

    private func store(_ fresh: Tokens) {
        tokens = fresh
        if let data = try? JSONEncoder().encode(fresh) { Keychain.write(data) }
    }
}

private enum Keychain {
    private static let query: [CFString: Any] = [
        kSecClass: kSecClassGenericPassword,
        kSecAttrService: "com.geraldinodr.app",
        kSecAttrAccount: "sesion",
    ]

    static func read() -> Data? {
        var result: CFTypeRef?
        let search = query.merging([kSecReturnData: true]) { $1 }
        return SecItemCopyMatching(search as CFDictionary, &result) == errSecSuccess ? result as? Data : nil
    }

    static func write(_ data: Data) {
        delete()
        let item = query.merging([
            kSecValueData: data,
            kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]) { $1 }
        SecItemAdd(item as CFDictionary, nil)
    }

    static func delete() { SecItemDelete(query as CFDictionary) }
}
