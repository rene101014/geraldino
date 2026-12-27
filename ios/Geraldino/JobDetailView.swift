import SwiftUI

struct JobDetailView: View {
    let id: String
    let me: Me
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var job: JobDetail?
    @State private var error: String?
    @State private var notice: String?
    @State private var sheet: JobAction?
    @State private var confirming: JobAction?
    @State private var removing: JobFile?
    @State private var busy = false
    @State private var editing = false

    var body: some View {
        List {
            if let job { content(job) }
        }
        .overlay {
            if job == nil {
                if let error {
                    ContentUnavailableView("No se pudo abrir", systemImage: "exclamationmark.triangle", description: Text(error))
                } else {
                    ProgressView()
                }
            }
        }
        .navigationTitle(job?.title ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .toolbar { if job?.edit != nil { Button("Editar") { editing = true } } }
        .sheet(isPresented: $editing) {
            if let job { WithChoices { JobFormView(choices: $0, job: job) { finish($0) } } }
        }
        .task(id: phase == .active) { if phase == .active { await load() } }
        .sheet(item: $sheet) { action in
            if let job {
                ActionSheet(action: action, job: job) { reply in finish(reply) }
            }
        }
        .confirmationDialog(
            confirming?.question ?? "", isPresented: .init(get: { confirming != nil }, set: { if !$0 { confirming = nil } }),
            titleVisibility: .visible, presenting: confirming
        ) { action in
            Button(action.confirm, role: action.destructive ? .destructive : nil) { run(["action": action.rawValue]) }
        }
        .confirmationDialog(
            "¿Quitar este archivo?", isPresented: .init(get: { removing != nil }, set: { if !$0 { removing = nil } }),
            titleVisibility: .visible, presenting: removing
        ) { file in
            Button("Quitar", role: .destructive) { run(["action": "quitar_archivo", "file_id": file.id]) }
        } message: { Text($0.name) }
        .alert(notice ?? "", isPresented: .init(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
            Button("Entendido") {}
        }
    }

    @ViewBuilder private func content(_ job: JobDetail) -> some View {
        let actions = job.actions.compactMap(JobAction.init)

        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text(job.title).font(.title2.bold())
                Text(job.clientName).foregroundStyle(.secondary)
                HStack {
                    Text(job.statusLabel).foregroundStyle(.tint)
                    if job.late { Text("Atrasado").foregroundStyle(.red) }
                }
                .font(.subheadline.weight(.semibold))
            }
            .padding(.vertical, 4)
        }

        if job.status == "en_revision", !job.finals.isEmpty {
            Section("Revisa los finales") { files(job.finals) }
        }

        if !actions.isEmpty {
            Section {
                ForEach(actions) { action in
                    Button(role: action.destructive ? .destructive : nil) {
                        if action.needsSheet { sheet = action } else { confirming = action }
                    } label: {
                        Label(action.title(for: me), systemImage: action.icon)
                            .foregroundStyle(action.destructive ? AnyShapeStyle(.red) : AnyShapeStyle(.tint))
                    }
                }
                .disabled(busy)
            } footer: {
                if job.actions.contains("material_listo"), me.role == "camarografo" {
                    Text("Primero sube los archivos a la carpeta de material, desde la computadora o aquí abajo.")
                }
            }
        }

        if job.deliveryUrl != nil || job.whatsappUrl != nil {
            Section("Entrega") {
                if let url = job.deliveryUrl {
                    Link(destination: url) { Label("Ver y descargar", systemImage: "arrow.down.circle") }
                    ShareLink(item: url) { Label("Compartir enlace", systemImage: "square.and.arrow.up") }
                }
                if let url = job.whatsappUrl {
                    Link(destination: url) { Label("Enviar por WhatsApp", systemImage: "message") }
                }
            }
        }

        Section("Detalles") {
            LabeledContent("Grabación", value: [Day.label(job.shootDate), job.shootTime].compactMap { $0 }.joined(separator: ", "))
            if let place = job.location {
                LabeledContent("Lugar", value: place)
                if let map = maps(place) { Link(destination: map) { Label("Cómo llegar", systemImage: "map") } }
            }
            if let people = job.people {
                LabeledContent("Camarógrafo", value: people.camera ?? "Sin asignar")
                LabeledContent("Editor", value: people.editor ?? "Sin asignar")
            }
            if let due = job.dueDate { LabeledContent("Entrega", value: Day.label(due)) }
            if let brief = job.brief { Text(brief).textSelection(.enabled) }
        }

        if !job.refs.isEmpty || job.folders.refs != nil || job.upload.contains("ref") {
            Section("Referencias") {
                files(job.refs)
                folder(job.folders.refs, "Carpeta de referencias")
                uploader(job, "ref", "Subir referencias")
            }
        }

        if !job.raw.isEmpty || job.folders.raw != nil || job.upload.contains("raw") {
            Section("Material") {
                folder(job.folders.raw, me.role.hasPrefix("cliente") ? "Descargar material" : "Carpeta de material")
                files(job.raw)
                uploader(job, "raw", "Subir desde el teléfono")
            }
        }

        if job.status != "en_revision" || job.finals.isEmpty,
           !job.finals.isEmpty || job.folders.finals != nil || job.upload.contains("final") {
            Section("Archivos finales") {
                files(job.finals)
                folder(job.folders.finals, "Carpeta de finales")
                uploader(job, "final", "Subir finales")
            }
        }

        if !job.history.isEmpty {
            Section("Historial") {
                ForEach(job.history) { event in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(event.message).font(.subheadline)
                        Text([event.by, Day.moment(event.at)].compactMap { $0 }.joined(separator: ", "))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    private func files(_ list: [JobFile]) -> some View {
        ForEach(list) { file in
            HStack {
                if let link = file.link {
                    Link(destination: link) { Label(file.name, systemImage: "doc").lineLimit(1) }
                } else {
                    Label(file.name, systemImage: "doc").lineLimit(1)
                }
                Spacer()
                if file.canRemove {
                    Button("Quitar \(file.name)", systemImage: "xmark.circle.fill") { removing = file }
                        .labelStyle(.iconOnly)
                        .foregroundStyle(.secondary)
                        .buttonStyle(.borderless)
                        .disabled(busy)
                }
            }
        }
    }

    @ViewBuilder private func folder(_ url: URL?, _ label: String) -> some View {
        if let url { Link(destination: url) { Label(label, systemImage: "folder") } }
    }

    @ViewBuilder private func uploader(_ job: JobDetail, _ kind: String, _ label: String) -> some View {
        if job.upload.contains(kind) {
            UploadRow(jobId: job.id, kind: kind, label: label) { await load() }
        }
    }

    private func maps(_ place: String) -> URL? {
        var parts = URLComponents(string: "https://maps.apple.com/")
        parts?.queryItems = [URLQueryItem(name: "q", value: place)]
        return parts?.url
    }

    private func run(_ body: [String: Any]) {
        busy = true
        Task {
            do {
                finish(try await session.post("api/movil/trabajos/\(id)/acciones", body))
            } catch {
                notice = error.localizedDescription
                await load()
            }
            busy = false
        }
    }

    private func finish(_ reply: ActionReply) {
        // Una advertencia significa que sí se hizo, pero hay algo que revisar.
        notice = reply.warning ?? reply.message
        Task { await load() }
    }

    private func load() async {
        do {
            job = try await session.get("api/movil/trabajos/\(id)")
            error = nil
        } catch is CancellationError {
        } catch let failure as AppError where failure.status == 404 {
            job = nil
            error = failure.message
        } catch {
            if job == nil { self.error = error.localizedDescription } else { notice = error.localizedDescription }
        }
    }
}
