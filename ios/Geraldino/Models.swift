import Foundation

struct Option: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
}

struct Me: Decodable {
    let id: String
    let name: String
    let email: String
    let role: String
    let roleLabel: String
    let accountId: String?
    let canCreate: Bool
    let accounts: [Option]
    let editors: [Option]

    var isClient: Bool { role == "cliente" }
    var isAdmin: Bool { role == "admin" }
    var isFinance: Bool { role == "finanzas" }
}

struct JobList: Decodable { let jobs: [Job] }

struct Job: Decodable, Identifiable, Hashable {
    let id: String
    let title: String
    let clientName: String
    let status: String
    let statusLabel: String
    let shootDate: String
    let shootTime: String?
    let location: String?
    let dueDate: String?
    let late: Bool
    // Solo los recibe el administrador.
    let camera: String?
    let editor: String?
}

struct JobFile: Decodable, Identifiable {
    let id: String
    let name: String
    let url: String
    let canRemove: Bool

    // Un enlace de referencia lo escribe una persona: solo se abre si es web.
    var link: URL? {
        guard let url = URL(string: url), ["http", "https"].contains(url.scheme?.lowercased()) else {
            return nil
        }
        return url
    }
}

struct JobDetail: Decodable {
    struct Folders: Decodable {
        let raw: URL?
        let refs: URL?
        let finals: URL?
    }

    struct Event: Decodable, Identifiable {
        let id: String
        let message: String
        let by: String?
        let at: String
    }

    let id: String
    let title: String
    let clientName: String
    let status: String
    let statusLabel: String
    let shootDate: String
    let shootTime: String?
    let location: String?
    let dueDate: String?
    let late: Bool
    let brief: String?
    // Texto y no enum: si la web agrega acciones, esta versión las ignora.
    let actions: [String]
    let upload: [String]
    let folders: Folders
    let refs: [JobFile]
    let raw: [JobFile]
    let finals: [JobFile]
    let deliveryUrl: URL?
    let whatsappUrl: URL?
    let editors: [Option]
    let editorId: String?
    let clientOwners: [String]
    let cameras: [Option]
    let myEditors: [Option]
    let myEditorId: String?
    let history: [Event]
    let edit: Edit?
    let people: People?

    struct Edit: Decodable {
        let accountId: String?
        let clientEmail: String?
        let clientWhatsapp: String?
        let cameraId: String?
        let requiresApproval: Bool
    }

    struct People: Decodable {
        let camera: String?
        let editor: String?
    }
}

struct ActionReply: Decodable {
    let message: String?
    let warning: String?
    let jobId: String?
}

// Fechas de calendario (AAAA-MM-DD), sin hora ni zona: se leen y escriben como
// el día que son, para que no se corran al día anterior.
enum Day {
    private static func formatter(_ format: String) -> DateFormatter {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: format == iso ? "en_US_POSIX" : "es_DO")
        f.dateFormat = format
        return f
    }

    private static let iso = "yyyy-MM-dd"
    private static let parser = formatter(iso)
    private static let long = formatter("EEEE, d 'de' MMMM")
    private static let withYear = formatter("d 'de' MMMM 'de' yyyy")

    static func date(_ text: String) -> Date? { parser.date(from: text) }
    static func text(_ date: Date) -> String { parser.string(from: date) }

    static func label(_ text: String) -> String {
        guard let date = date(text) else { return text }
        if Calendar.current.isDateInToday(date) { return "Hoy" }
        if Calendar.current.isDateInTomorrow(date) { return "Mañana" }
        // De otro año, el año importa más que el día de la semana.
        guard Calendar.current.isDate(date, equalTo: .now, toGranularity: .year) else { return withYear.string(from: date) }
        let label = long.string(from: date)
        return label.prefix(1).uppercased() + label.dropFirst()
    }

    static func moment(_ text: String) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let date = f.date(from: text) ?? ISO8601DateFormatter().date(from: text) else { return "" }
        return date.formatted(
            .dateTime.day().month(.abbreviated).hour().minute().locale(Locale(identifier: "es_DO"))
        )
    }
}
