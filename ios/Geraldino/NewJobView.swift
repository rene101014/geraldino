import SwiftUI

// El camarógrafo crea una grabación; el cliente solicita agenda.
struct NewJobView: View {
    let me: Me
    let created: (String) -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var account: String
    @State private var clientName = ""
    @State private var date = Date.now
    @State private var time = ""
    @State private var place = ""
    @State private var brief = ""
    @State private var links = ""
    @State private var editor = ""
    @State private var picked: [PickedFile] = []
    @State private var progress: String?
    @State private var error: String?
    @State private var createdId: String?

    init(me: Me, created: @escaping (String) -> Void) {
        self.me = me
        self.created = created
        _account = State(initialValue: me.isClient ? me.accountId ?? "" : "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField(me.isClient ? "Qué necesitas" : "Título", text: $title)
                    clientFields
                }
                Section {
                    // El cliente no puede pedir fechas pasadas; el camarógrafo sí
                    // puede registrar algo que ya grabó.
                    if me.isClient {
                        DatePicker("Fecha que prefieres", selection: $date, in: Calendar.current.startOfDay(for: .now)..., displayedComponents: .date)
                    } else {
                        DatePicker("Fecha", selection: $date, displayedComponents: .date)
                    }
                    TextField("Hora (3:00 p. m.)", text: $time)
                    TextField("Lugar", text: $place)
                    if me.editors.count > 1 {
                        Picker("Editor", selection: $editor) {
                            Text("Elige").tag("")
                            ForEach(me.editors) { Text($0.name).tag($0.id) }
                        }
                    }
                }
                Section(me.isClient ? "Cuéntanos la idea" : "Instrucciones") {
                    TextField("Descripción", text: $brief, axis: .vertical).lineLimit(3...8)
                }
                Section("Referencias (opcional)") {
                    TextField("Enlaces, uno por línea", text: $links, axis: .vertical)
                        .lineLimit(1...5)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    if me.isClient {
                        ForEach(picked) { Label($0.name, systemImage: "doc").lineLimit(1) }
                            .onDelete { picked.remove(atOffsets: $0) }
                        FilePickers(label: "Agregar fotos o videos") { picked += $0 }
                    }
                }
                if let error { Section { Text(error).foregroundStyle(.red) } }
                if let progress { Section { HStack { ProgressView(); Text(progress) } } }
            }
            .disabled(progress != nil || createdId != nil)
            .navigationTitle(me.isClient ? "Solicitar agenda" : "Nueva grabación")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { close() }.disabled(progress != nil)
                }
                ToolbarItem(placement: .confirmationAction) {
                    // Si ya se creó pero algo falló después, no se puede reenviar:
                    // quedaría duplicado.
                    if createdId != nil {
                        Button("Abrir") { close() }
                    } else {
                        Button(me.isClient ? "Enviar" : "Crear", action: send).disabled(!ready)
                    }
                }
            }
        }
        .interactiveDismissDisabled(progress != nil)
    }

    @ViewBuilder private var clientFields: some View {
        if me.isClient {
            if me.accounts.count > 1 {
                Picker("Marca", selection: $account) {
                    ForEach(me.accounts) { Text($0.name).tag($0.id) }
                }
            }
        } else {
            Picker("Cliente", selection: $account) {
                Text("Otro").tag("")
                ForEach(me.accounts) { Text($0.name).tag($0.id) }
            }
            if account.isEmpty { TextField("Nombre del cliente", text: $clientName) }
        }
    }

    private var ready: Bool {
        !title.trimmingCharacters(in: .whitespaces).isEmpty
            && (!account.isEmpty || !clientName.trimmingCharacters(in: .whitespaces).isEmpty)
            && (me.editors.count < 2 || !editor.isEmpty)
            && progress == nil
    }

    private func close() {
        dismiss()
        if let createdId { created(createdId) }
    }

    private func send() {
        var body = [
            "title": title, "shoot_date": Day.text(date), "shoot_time": time,
            "location": place, "brief": brief, "refs": links,
        ]
        if account.isEmpty { body["client_name"] = clientName } else { body["account_id"] = account }
        if !editor.isEmpty { body["editor_id"] = editor }
        progress = "Enviando…"
        error = nil
        Task {
            defer { progress = nil }
            do {
                let reply: ActionReply = try await session.post("api/movil/trabajos", body)
                guard let id = reply.jobId else { throw AppError(message: "No se pudo crear.") }
                createdId = id
                var problems = [reply.warning].compactMap { $0 }
                for (index, file) in picked.enumerated() {
                    let label = "Subiendo referencia \(index + 1) de \(picked.count)"
                    progress = label
                    do {
                        try await Uploader.send(file, job: id, kind: "ref", session: session) {
                            progress = "\(label), \($0)%"
                        }
                        file.discard()
                    } catch {
                        problems.append("No subió \(file.name): \(error.localizedDescription)")
                    }
                }
                if problems.isEmpty { close() } else { error = "Se creó, pero: " + problems.joined(separator: " ") }
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}
