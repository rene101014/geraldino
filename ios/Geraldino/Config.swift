import Foundation

enum Config {
    static let api = url("GERALDINO_API", "https://www.geraldinodr.com")
    static let supabase = url("GERALDINO_SUPABASE", "https://yfgxunkkeiziuaqybwch.supabase.co")
    // Llave pública: es la misma que ya viaja en la página web. No da acceso a
    // nada sin iniciar sesión.
    static let supabaseKey = "sb_publishable_5Fk7hEekVxqnoIgZwt_1vg_G8uMCFN3"
    static let forgotPassword = api.appending(path: "admin/login")

    // Solo en desarrollo se puede apuntar a un servidor de prueba.
    private static func url(_ key: String, _ production: String) -> URL {
        #if DEBUG
        if let test = ProcessInfo.processInfo.environment[key], let url = URL(string: test) {
            return url
        }
        #endif
        return URL(string: production)!
    }
}
