import SwiftUI

// Formulario del administrador: crear o editar una grabación completa.
struct JobFormView: View {
    let choices: Choices
    let job: JobDetail?
    let saved: (ActionReply) -> Void
    @Environment(Session.self) private var session
    @State private var title: String
    @State private var account: String
    @State private var clientName: String
    @State private var clientEmail: String
    @State private var clientWhatsapp: String
    @State private var date: Date
    @State private var time: String
    @State private var place: String
    @State private var due: Date?
    @State private var camera: String
    @State private var editor: String
    @State private var brief: String
    @State private var links = ""
    @State private var approval: Bool

    init(choices: Choices, job: JobDetail?, saved: @escaping (ActionReply) -> Void) {
        self.choices = choices
        self.job = job
        self.saved = saved
        let e = job?.edit
        _title = State(initialValue: job?.title ?? "")
        _account = State(initialValue: e?.accountId ?? "")
        _clientName = State(initialValue: job?.clientName ?? "")
        _clientEmail = State(initialValue: e?.clientEmail ?? "")
        _clientWhatsapp = State(initialValue: e?.clientWhatsapp ?? "")
        _date = State(initialValue: job.flatMap { Day.date($0.shootDate) } ?? .now)
        _time = State(initialValue: job?.shootTime ?? "")
        _place = State(initialValue: job?.location ?? "")
        _due = State(initialValue: job?.dueDate.flatMap(Day.date))
        // Si solo hay una persona, no hay nada que elegir.
        _camera = State(initialValue: job == nil ? choices.cameras.only : e?.cameraId ?? "")
        _editor = State(initialValue: job == nil ? choices.editors.only : job?.editorId ?? "")
        _brief = State(initialValue: job?.brief ?? "")
        _approval = State(initialValue: e?.requiresApproval ?? true)
    }

    var body: some View {
        FormSheet(title: job == nil ? "Nueva grabación" : "Editar grabación", ready: ready, save: save) {
            Section {
                TextField("Título", text: $title)
                OptionPicker(label: "Cliente", none: "Otro", options: choices.accountOptions, selection: $account)
                    .onChange(of: account) {
                        // Vacío: el servidor completa con la ficha del cliente nuevo.
                        clientName = ""; clientEmail = ""; clientWhatsapp = ""
                    }
                if account.isEmpty { TextField("Nombre del cliente", text: $clientName) }
            }
            Section("Grabación") {
                DatePicker("Fecha", selection: $date, displayedComponents: .date)
                TextField("Hora (3:00 p. m.)", text: $time)
                TextField("Lugar", text: $place)
                OptionPicker(label: "Camarógrafo", none: "Sin asignar", options: people(choices.cameras, camera, job?.people?.camera), selection: $camera)
            }
            Section {
                OptionPicker(label: "Editor", none: "Sin asignar", options: people(choices.editors, editor, job?.people?.editor), selection: $editor)
                OptionalDate(label: "Fecha de entrega", date: $due)
                Toggle("Aprobar antes de entregar", isOn: $approval)
            } header: {
                Text("Edición y entrega")
            } footer: {
                if !approval { Text("Los finales le llegan al cliente en cuanto el editor termina.") }
            }
            Section("Instrucciones") {
                TextField("Las ven el camarógrafo y el editor", text: $brief, axis: .vertical).lineLimit(3...8)
                if job == nil {
                    TextField("Enlaces de referencia, uno por línea", text: $links, axis: .vertical).lineLimit(1...5)
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                }
            }
            Section {
                TextField("Correo", text: $clientEmail).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("WhatsApp", text: $clientWhatsapp).keyboardType(.phonePad)
            } header: {
                Text("Contacto para la entrega")
            } footer: {
                if !account.isEmpty { Text("Vacío: se usa el de su ficha del CRM.") }
            }
        }
    }

    private var ready: Bool { !title.trimmed.isEmpty && (!account.isEmpty || !clientName.trimmed.isEmpty) }

    // Alguien que ya no está activo se conserva mientras no se cambie.
    private func people(_ list: [Option], _ current: String, _ name: String?) -> [Option] {
        current.isEmpty || list.contains { $0.id == current } ? list : list + [Option(id: current, name: name ?? "El que tenía")]
    }

    private func save() async throws {
        var body: [String: Any] = [
            "title": title.trimmed, "shoot_date": Day.text(date), "shoot_time": time, "location": place, "brief": brief,
            "client_name": clientName.trimmed, "client_email": clientEmail.trimmed, "client_whatsapp": clientWhatsapp.trimmed,
            "requires_approval": approval, "refs": links,
        ]
        if !account.isEmpty { body["account_id"] = account }
        if !camera.isEmpty { body["camera_id"] = camera }
        if !editor.isEmpty { body["editor_id"] = editor }
        if let due { body["due_date"] = Day.text(due) }
        saved(try await session.post(job.map { "api/movil/trabajos/\($0.id)" } ?? "api/movil/trabajos", body))
    }
}

private extension [Option] {
    var only: String { count == 1 ? self[0].id : "" }
}
