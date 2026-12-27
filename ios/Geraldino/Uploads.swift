import CoreTransferable
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

// Copia temporal de lo que eligió la persona: el original deja de estar
// disponible en cuanto se cierra el selector.
struct PickedFile: Transferable, Identifiable {
    let id = UUID()
    let url: URL
    var name: String { url.lastPathComponent }

    init(copying source: URL) throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        url = folder.appending(path: source.lastPathComponent)
        try FileManager.default.copyItem(at: source, to: url)
    }

    func discard() { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .movie) { try PickedFile(copying: $0.file) }
        FileRepresentation(importedContentType: .image) { try PickedFile(copying: $0.file) }
    }
}

struct FilePickers: View {
    let label: String
    let picked: ([PickedFile]) -> Void
    @State private var photos: [PhotosPickerItem] = []
    @State private var importing = false
    @State private var loading = false
    @State private var error: String?

    var body: some View {
        PhotosPicker(selection: $photos, maxSelectionCount: 20) {
            HStack {
                Label(label, systemImage: "photo.on.rectangle")
                if loading { Spacer(); ProgressView() }
            }
        }
        .disabled(loading)
        .onChange(of: photos) { _, items in
            guard !items.isEmpty else { return }
            photos = []
            loading = true
            error = nil
            Task {
                var files: [PickedFile] = []
                for item in items {
                    if let file = try? await item.loadTransferable(type: PickedFile.self) { files.append(file) }
                }
                loading = false
                if files.count < items.count { error = "Algunos archivos no se pudieron leer." }
                picked(files)
            }
        }
        Button("Elegir de Archivos", systemImage: "folder") { importing = true }
            .fileImporter(isPresented: $importing, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
                guard case .success(let urls) = result else { return }
                let files = urls.compactMap { url -> PickedFile? in
                    let scoped = url.startAccessingSecurityScopedResource()
                    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                    return try? PickedFile(copying: url)
                }
                error = files.count < urls.count ? "Algunos archivos no se pudieron leer." : nil
                picked(files)
            }
        if let error { Text(error).font(.callout).foregroundStyle(.red) }
    }
}

struct UploadRow: View {
    let jobId: String
    let kind: String
    let label: String
    let finished: () async -> Void
    @Environment(Session.self) private var session
    @State private var progress: String?
    @State private var failed: [PickedFile] = []
    @State private var error: String?

    var body: some View {
        if let progress {
            HStack { ProgressView(); Text(progress).font(.callout) }
        } else {
            FilePickers(label: label) { files in upload(files) }
            if let error {
                Text(error).font(.callout).foregroundStyle(.red)
                Button("Intentar de nuevo", systemImage: "arrow.clockwise") { upload(failed) }
            }
        }
    }

    private func upload(_ files: [PickedFile]) {
        guard !files.isEmpty else { return }
        failed = []
        error = nil
        progress = "Preparando…"
        Task {
            // Que la pantalla no se apague a mitad de una subida.
            UIApplication.shared.isIdleTimerDisabled = true
            defer { UIApplication.shared.isIdleTimerDisabled = false }
            for (index, file) in files.enumerated() {
                let label = files.count > 1 ? "Subiendo \(index + 1) de \(files.count)" : "Subiendo"
                progress = label
                do {
                    try await Uploader.send(file, job: jobId, kind: kind, session: session) { progress = "\(label), \($0)%" }
                    file.discard()
                } catch {
                    failed.append(file)
                    self.error = "No subió \(file.name). \(error.localizedDescription)"
                }
            }
            progress = nil
            await finished()
        }
    }
}

// Subida reanudable directo a Google Drive, por partes. Si se corta, pregunta
// por dónde iba y sigue desde ahí (igual que components/oficina/uploader.tsx).
enum Uploader {
    private struct Ticket: Decodable { let url: URL }
    private struct Uploaded: Decodable { let id: String }
    private struct Done: Decodable { let ok: Bool }
    private static let chunk: Int64 = 8 * 1024 * 1024 // Google exige múltiplos de 256 KB
    private static let maxRetries = 6

    @MainActor
    static func send(
        _ file: PickedFile, job: String, kind: String, session: Session, progress: (Int) -> Void
    ) async throws {
        let size = Int64(try file.url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0)
        guard size > 0 else { throw AppError(message: "El archivo está vacío.") }
        // iOS suspende la app al salir; esto da un margen para terminar la parte.
        let background = UIApplication.shared.beginBackgroundTask()
        defer { UIApplication.shared.endBackgroundTask(background) }

        let type = UTType(filenameExtension: file.url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let ticket: Ticket = try await session.post(
            "api/oficina/\(job)/upload", ["kind": kind, "name": file.name, "type": type, "size": size]
        )
        let id = try await transfer(file.url, size: size, to: ticket.url, progress: progress)
        let _: Done = try await session.post("api/oficina/\(job)/files", ["kind": kind, "fileId": id])
    }

    @MainActor
    private static func transfer(_ file: URL, size: Int64, to url: URL, progress: (Int) -> Void) async throws -> String {
        var offset: Int64 = 0
        var retries = 0
        var check = false
        while true {
            var request = URLRequest(url: url)
            request.httpMethod = "PUT"
            var body = Data()
            if check {
                request.setValue("bytes */\(size)", forHTTPHeaderField: "Content-Range")
            } else {
                body = try await read(file, from: offset)
                request.setValue("bytes \(offset)-\(offset + Int64(body.count) - 1)/\(size)", forHTTPHeaderField: "Content-Range")
            }
            var status = 0
            do {
                let (data, response) = try await URLSession.shared.upload(for: request, from: body)
                let http = response as? HTTPURLResponse
                status = http?.statusCode ?? 0
                if status == 200 || status == 201 { return try JSONDecoder().decode(Uploaded.self, from: data).id }
                if status == 308 {
                    let last = http?.value(forHTTPHeaderField: "Range")?.split(separator: "-").last.flatMap { Int64($0) }
                    let next = last.map { $0 + 1 } ?? 0
                    if next > offset { retries = 0 } else { retries += 1 }
                    guard retries <= maxRetries else { throw AppError(message: "Google no recibe el archivo.") }
                    offset = next
                    check = false
                    progress(Int(Double(offset) / Double(size) * 100))
                    continue
                }
            } catch let error as URLError where error.code != .cancelled {
                // Corte de conexión: se reintenta abajo.
            }
            if check, (400..<500).contains(status), status != 429 {
                throw AppError(message: "Google rechazó el archivo. Súbelo otra vez.")
            }
            retries += 1
            guard retries <= maxRetries else { throw AppError(message: "Se perdió la conexión.") }
            check = true
            try await Task.sleep(for: .seconds(min(30, 1 << retries)))
        }
    }

    // Fuera del hilo principal: leer 8 MB trabaría la pantalla.
    private nonisolated static func read(_ file: URL, from offset: Int64) async throws -> Data {
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        try handle.seek(toOffset: UInt64(offset))
        guard let data = try handle.read(upToCount: Int(chunk)), !data.isEmpty else {
            throw AppError(message: "El archivo ya no se puede leer.")
        }
        return data
    }
}
