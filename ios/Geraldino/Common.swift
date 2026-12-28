import SwiftUI

// Pantalla que carga algo del servidor: espera, error con reintento, deslizar
// para actualizar y recarga al volver o cuando cambia `version`.
struct Remote<Value: Decodable, Content: View>: View {
    let path: String
    var version = 0
    @ViewBuilder let content: (Value) -> Content
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var value: Value?
    @State private var error: String?

    var body: some View {
        List {
            if let value {
                if let error { Text(error).font(.callout).foregroundStyle(.red) }
                content(value)
            }
        }
        .overlay {
            if value == nil {
                if let error {
                    ContentUnavailableView {
                        Label("No se pudo cargar", systemImage: "exclamationmark.triangle")
                    } description: {
                        Text(error)
                    } actions: {
                        Button("Intentar de nuevo") { Task { await load() } }.buttonStyle(.borderedProminent)
                    }
                } else {
                    ProgressView()
                }
            }
        }
        .refreshable { await load() }
        .task(id: phase == .active) { if phase == .active { await load() } }
        .onChange(of: version) { Task { await load() } }
    }

    private func load() async {
        do {
            value = try await session.get(path)
            error = nil
        } catch is CancellationError {
        } catch let failure as AppError where failure.status == 404 {
            value = nil
            error = failure.message
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct Saved: Decodable {
    let id: String?
    let count: Int?
}

// Ejecuta un cambio sin dejar que un doble toque lo repita, y al terminar pide
// recargar la pantalla (`version`).
@MainActor @Observable
final class Runner {
    private(set) var busy = false
    private(set) var version = 0
    var notice: String?

    func reload() { version += 1 }

    func run(reload: Bool = true, _ work: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true
        Task {
            do {
                try await work()
                if reload { version += 1 }
            } catch is CancellationError {} catch { notice = error.localizedDescription }
            busy = false
        }
    }
}

extension View {
    func notices(_ runner: Runner) -> some View {
        alert(
            runner.notice ?? "",
            isPresented: .init(get: { runner.notice != nil }, set: { if !$0 { runner.notice = nil } })
        ) {
            Button("Entendido") {}
        }
    }
}

// Marco de todos los formularios: cerrar, guardar, error y espera.
struct FormSheet<Fields: View>: View {
    let title: String
    var ready = true
    let save: () async throws -> Void
    @ViewBuilder let fields: Fields
    @Environment(\.dismiss) private var dismiss
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                if let error { Text(error).foregroundStyle(.red) }
                fields.disabled(busy)
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else { Button("Guardar", action: submit).disabled(!ready) }
                }
            }
        }
        .interactiveDismissDisabled()
    }

    private func submit() {
        busy = true
        error = nil
        Task {
            do {
                try await save()
                dismiss()
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }
}

struct OptionalDate: View {
    let label: String
    @Binding var date: Date?

    var body: some View {
        Toggle(label, isOn: .init(get: { date != nil }, set: { date = $0 ? .now : nil }))
        if let current = date {
            DatePicker("Día", selection: .init(get: { current }, set: { date = $0 }), displayedComponents: .date)
        }
    }
}

struct OptionPicker: View {
    let label: String
    let none: String
    let options: [Option]
    @Binding var selection: String

    var body: some View {
        Picker(label, selection: $selection) {
            Text(none).tag("")
            ForEach(options) { Text($0.name).tag($0.id) }
        }
    }
}

struct StatusTag: View {
    let label: String
    let status: String

    var body: some View {
        Text(label)
            .font(.caption.weight(.semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(color.opacity(0.16), in: .capsule)
    }

    private var color: Color {
        switch status {
        case "aceptada", "active", "activo", "entregado", "Saldada", "Pagado": .green
        case "rechazada", "vencida", "cancelado", "Vencida", "Vencido": .red
        case "enviada", "submitted", "en_progreso", "programada", "en_revision", "solicitado": .accentColor
        default: .secondary
        }
    }
}

enum Money {
    static func text(_ amount: Double, _ currency: String) -> String {
        let number = amount.formatted(.number.precision(.fractionLength(2)).locale(Locale(identifier: "en_US")))
        return (currency == "USD" ? "US$" : "RD$") + number
    }

    // Acepta "85,000.50" y "85000". Nada escrito vale cero.
    static func parse(_ text: String) -> Double? {
        let clean = text.replacingOccurrences(of: ",", with: "").trimmingCharacters(in: .whitespaces)
        return clean.isEmpty ? 0 : Double(clean)
    }

    static func plain(_ amount: Double) -> String {
        amount.formatted(.number.grouping(.never).precision(.fractionLength(0...2)).locale(Locale(identifier: "en_US")))
    }
}

// Un monto: se escribe a la derecha, con el teclado de números.
struct AmountField: View {
    let label: String
    var prompt = "0"
    @Binding var text: String

    var body: some View {
        LabeledContent(label) {
            TextField(prompt, text: $text).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
        }
    }
}

extension Encodable {
    // Para mandar un borrador completo dentro de una petición.
    func json() throws -> Any { try JSONSerialization.jsonObject(with: JSONEncoder().encode(self)) }
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }

    func matches(_ search: String) -> Bool {
        search.trimmed.isEmpty || localizedStandardContains(search.trimmed)
    }
}

// Listas para los formularios.
struct Choices: Decodable {
    struct Account: Decodable, Identifiable {
        let id: String
        let name: String
        let email: String?
        let type: String
    }

    let accounts: [Account]
    let services: [Option]
    let cameras: [Option]
    let editors: [Option]

    var accountOptions: [Option] { accounts.map { Option(id: $0.id, name: $0.name) } }
    var agencies: [Option] { accounts.filter { $0.type == "agencia" }.map { Option(id: $0.id, name: $0.name) } }
}

// Carga las listas antes de mostrar un formulario que las necesita.
struct WithChoices<Content: View>: View {
    @ViewBuilder let content: (Choices) -> Content
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var choices: Choices?
    @State private var error: String?

    var body: some View {
        if let choices {
            content(choices)
        } else {
            NavigationStack {
                VStack {
                    if let error {
                        ContentUnavailableView("No se pudo cargar", systemImage: "wifi.slash", description: Text(error))
                    } else {
                        ProgressView()
                    }
                }
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } } }
            }
            .task {
                do { choices = try await session.get("api/movil/opciones") } catch { self.error = error.localizedDescription }
            }
        }
    }
}
