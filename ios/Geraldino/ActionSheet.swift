import SwiftUI

enum JobAction: String, Identifiable {
    case confirmar, material_listo, finales_listos, aprobar, pedir_cambios
    case deshacer_envio, enviar_a_mi_editor, cancelar

    var id: String { rawValue }
    var needsSheet: Bool { ![.aprobar, .deshacer_envio, .cancelar].contains(self) }
    var destructive: Bool { self == .cancelar }

    func title(for me: Me) -> String {
        switch self {
        case .confirmar: me.role == "camarografo" ? "Yo la grabo, confirmar" : "Confirmar grabación"
        case .material_listo: "Material listo"
        case .finales_listos: "Finales listos"
        case .aprobar: "Aprobar y entregar"
        case .pedir_cambios: "Pedir cambios"
        case .deshacer_envio: "Deshacer envío del material"
        case .enviar_a_mi_editor: "Enviar a tu editor"
        case .cancelar: me.isClient ? "Retirar solicitud" : "Cancelar trabajo"
        }
    }

    var icon: String {
        switch self {
        case .confirmar: "calendar.badge.checkmark"
        case .material_listo, .finales_listos: "checkmark.circle"
        case .aprobar: "paperplane"
        case .pedir_cambios: "arrow.uturn.backward.circle"
        case .deshacer_envio: "arrow.uturn.backward"
        case .enviar_a_mi_editor: "person.crop.circle.badge.checkmark"
        case .cancelar: "xmark.circle"
        }
    }

    var question: String {
        switch self {
        case .aprobar: "Los finales le llegan al cliente y no se puede deshacer."
        case .deshacer_envio: "Quien recibió el material pierde el acceso."
        default: "¿Seguro que quieres cancelarlo?"
        }
    }

    var confirm: String {
        switch self {
        case .aprobar: "Entregar al cliente"
        case .deshacer_envio: "Deshacer envío"
        default: "Sí, cancelar"
        }
    }
}

// Formulario de las acciones que piden algún dato.
struct ActionSheet: View {
    private static let undecided = "sin elegir"

    let action: JobAction
    let job: JobDetail
    let done: (ActionReply) -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var date: Date
    @State private var time: String
    @State private var person: String
    @State private var note = ""
    @State private var error: String?
    @State private var busy = false

    init(action: JobAction, job: JobDetail, done: @escaping (ActionReply) -> Void) {
        self.action = action
        self.job = job
        self.done = done
        _date = State(initialValue: Day.date(job.shootDate) ?? .now)
        _time = State(initialValue: job.shootTime ?? "")
        func preset(_ options: [Option], _ current: String?) -> String {
            options.first { $0.id == current }?.id ?? (options.count == 1 ? options[0].id : "")
        }
        let initial = switch action {
        case .confirmar: preset(job.cameras, nil)
        // Sin preselección automática: hay que elegir entre editor y cliente.
        case .material_listo: job.editors.first { $0.id == job.editorId }?.id ?? Self.undecided
        case .enviar_a_mi_editor: preset(job.myEditors, job.myEditorId)
        default: ""
        }
        _person = State(initialValue: initial)
    }

    var body: some View {
        NavigationStack {
            Form {
                fields
                if let error { Text(error).foregroundStyle(.red) }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else { Button("Enviar", action: send).disabled(!ready) }
                }
            }
        }
        .interactiveDismissDisabled(busy)
        .presentationDetents([.medium, .large])
    }

    private var title: String {
        switch action {
        case .confirmar: "Confirmar grabación"
        case .material_listo: "Material listo"
        case .finales_listos: "Finales listos"
        case .pedir_cambios: "Pedir cambios"
        default: "Enviar a tu editor"
        }
    }

    @ViewBuilder private var fields: some View {
        switch action {
        case .confirmar:
            DatePicker("Fecha", selection: $date, displayedComponents: .date)
            TextField("Hora (3:00 p. m.)", text: $time)
            if !job.cameras.isEmpty { picker("Camarógrafo", job.cameras) }
        case .material_listo:
            Section {
                Picker("Enviar a", selection: $person) {
                    ForEach(job.editors) { Text("\($0.name) (editor nuestro)").tag($0.id) }
                    if !job.clientOwners.isEmpty {
                        Text("\(job.clientOwners.joined(separator: " y ")) (cliente)").tag("cliente")
                    }
                    Text("Sin editor: que René lo asigne").tag("")
                }
                .pickerStyle(.inline)
                .labelsHidden()
            } header: {
                Text("Enviar el material a")
            }
            noteField("Nota (opcional)")
        case .enviar_a_mi_editor:
            if job.myEditors.isEmpty {
                Text("Todavía no tienes editores. Agrégalos en la web, en Tu equipo.")
                Link("Abrir Tu equipo", destination: Config.api.appending(path: "oficina/equipo"))
            } else {
                picker("Editor", job.myEditors)
            }
        case .pedir_cambios:
            noteField("Qué hay que cambiar")
        default:
            noteField("Nota (opcional)")
        }
    }

    private func picker(_ label: String, _ options: [Option]) -> some View {
        Picker(label, selection: $person) {
            Text("Elige").tag("")
            ForEach(options) { Text($0.name).tag($0.id) }
        }
    }

    private func noteField(_ label: String) -> some View {
        TextField(label, text: $note, axis: .vertical).lineLimit(3...8)
    }

    private var ready: Bool {
        switch action {
        case .confirmar: job.cameras.isEmpty || !person.isEmpty
        case .material_listo: person != Self.undecided
        case .enviar_a_mi_editor: !person.isEmpty
        case .pedir_cambios: !note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        default: true
        }
    }

    private func send() {
        var body: [String: Any] = ["action": action.rawValue]
        switch action {
        case .confirmar:
            body["shoot_date"] = Day.text(date)
            body["shoot_time"] = time
            if !person.isEmpty { body["camera_id"] = person }
        case .material_listo:
            body["target"] = person
            body["note"] = note
        case .enviar_a_mi_editor:
            body["client_editor_id"] = person
        default:
            body["note"] = note
        }
        busy = true
        error = nil
        Task {
            do {
                let reply: ActionReply = try await session.post("api/movil/trabajos/\(job.id)/acciones", body)
                dismiss()
                done(reply)
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }
}
