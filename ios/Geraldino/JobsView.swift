import SwiftUI

struct JobsView: View {
    let me: Me
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var jobs: [Job]?
    @State private var error: String?
    @State private var path: [String] = []
    @State private var creating = false
    @State private var search = ""
    @State private var history = false
    @State private var notice: String?

    var body: some View {
        NavigationStack(path: $path) {
            List {
                if let error { Text(error).foregroundStyle(.red) }
                if me.isAdmin, jobs?.isEmpty == false {
                    Picker("Mostrar", selection: $history) {
                        Text("En curso").tag(false)
                        Text("Terminados").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                    if sections.isEmpty {
                        Text(!search.trimmed.isEmpty ? "Sin resultados." : history ? "Nada terminado todavía." : "No hay nada en curso.")
                            .foregroundStyle(.secondary)
                    }
                }
                ForEach(sections, id: \.title) { section in
                    Section(section.title) {
                        ForEach(section.jobs) { job in
                            NavigationLink(value: job.id) { JobRow(job: job, showDate: section.showDate) }
                        }
                    }
                }
            }
            .overlay { placeholder }
            .navigationTitle(title)
            .navigationDestination(for: String.self) { JobDetailView(id: $0, me: me) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Menu {
                        Section("\(me.name), \(me.roleLabel.lowercased())") {
                            Button("Salir", systemImage: "rectangle.portrait.and.arrow.right") {
                                session.signOut()
                            }
                        }
                    } label: {
                        Label("Cuenta", systemImage: "person.crop.circle")
                    }
                }
                if me.canCreate {
                    ToolbarItem(placement: .primaryAction) {
                        Button(createLabel, systemImage: me.isClient ? "calendar.badge.plus" : "plus") {
                            creating = true
                        }
                    }
                }
            }
            .refreshable { await load() }
            .sheet(isPresented: $creating) {
                if me.isAdmin {
                    WithChoices {
                        JobFormView(choices: $0, job: nil) { reply in
                            notice = reply.warning
                            if let id = reply.jobId { path = [id] }
                        }
                    }
                } else {
                    NewJobView(me: me) { id in path = [id] }
                }
            }
            .modifier(Search(active: me.isAdmin, text: $search))
            .alert(notice ?? "", isPresented: .init(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
                Button("Entendido") {}
            }
            // Al volver del detalle o a la app, algo pudo cambiar.
            .task(id: path.isEmpty && phase == .active) {
                if path.isEmpty, phase == .active { await load() }
            }
        }
    }

    @ViewBuilder private var placeholder: some View {
        if jobs == nil, error == nil {
            ProgressView()
        } else if jobs?.isEmpty == true {
            ContentUnavailableView {
                Label("Nada por ahora", systemImage: "film.stack")
            } description: {
                Text(emptyText)
            } actions: {
                if me.canCreate {
                    Button(createLabel) { creating = true }.buttonStyle(.borderedProminent)
                }
            }
        }
    }

    private var createLabel: String { me.isClient ? "Solicitar agenda" : "Nueva grabación" }

    private var title: String {
        switch me.role {
        case "admin": "Oficina"
        case "camarografo": "Tus grabaciones"
        case "editor": "Para editar"
        case "cliente_editor": "Material"
        default: "Tus trabajos"
        }
    }

    private var emptyText: String {
        switch me.role {
        case "camarografo": "Crea una grabación cuando tengas una."
        case "cliente": "Solicita agenda para tu primer trabajo."
        case "cliente_editor": "Aquí aparece el material que te envíen."
        default: "Los trabajos aparecen aquí."
        }
    }

    private struct Group { let title: String; let jobs: [Job]; var showDate = true }

    private var sections: [Group] {
        let all = (jobs ?? []).filter {
            $0.title.matches(search) || $0.clientName.matches(search)
                || ($0.camera ?? "").matches(search) || ($0.editor ?? "").matches(search)
        }
        func pick(_ title: String, _ statuses: String..., oldestFirst: Bool = false) -> Group {
            let list = all.filter { statuses.contains($0.status) }
                .sorted { oldestFirst ? $0.shootDate < $1.shootDate : $0.shootDate > $1.shootDate }
            return Group(title: title, jobs: list)
        }
        let groups: [Group]
        switch me.role {
        case "camarografo":
            // Agenda por día; lo atrasado queda arriba con su fecha.
            let days = Dictionary(grouping: all.filter { $0.status == "programado" }, by: \.shootDate)
                .sorted { $0.key < $1.key }
                .map { Group(title: Day.label($0.key), jobs: $0.value, showDate: false) }
            groups = [pick("Solicitudes por confirmar", "solicitado", oldestFirst: true)] + days
                + [pick("Anteriores", "en_edicion", "en_cliente", "en_revision", "entregado")]
        case "editor":
            let mine = all.filter { $0.status == "en_edicion" }
                .sorted { ($0.dueDate ?? "9999") < ($1.dueDate ?? "9999") }
            groups = [
                Group(title: "Listos para editar", jobs: mine),
                pick("Esperando material", "programado", oldestFirst: true),
                pick("Anteriores", "en_revision", "entregado", "en_cliente"),
            ]
        case "cliente":
            groups = [
                pick("Material listo para ti", "en_cliente"),
                pick("Solicitudes por confirmar", "solicitado", oldestFirst: true),
                pick("Próximas grabaciones", "programado", oldestFirst: true),
                pick("En proceso", "en_edicion", "en_revision"),
                pick("Entregados", "entregado"),
                pick("Cancelados", "cancelado"),
            ]
        case "cliente_editor":
            groups = [pick("Para descargar", "en_cliente")]
        case "admin" where history:
            groups = [pick("Entregados", "entregado"), pick("Cancelados", "cancelado")]
        default:
            groups = [
                pick("Por aprobar", "en_revision"),
                pick("Solicitudes por confirmar", "solicitado", oldestFirst: true),
                pick("Por grabar", "programado", oldestFirst: true),
                pick("En edición", "en_edicion"),
                pick("Con el cliente", "en_cliente"),
            ]
        }
        return groups.filter { !$0.jobs.isEmpty }
    }

    private func load() async {
        do {
            let reply: JobList = try await session.get("api/movil/trabajos")
            jobs = reply.jobs
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct JobRow: View {
    let job: Job
    let showDate: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(job.title).font(.headline)
            Text(job.clientName).foregroundStyle(.secondary)
            if !when.isEmpty {
                Label(when, systemImage: "calendar").font(.subheadline).foregroundStyle(.secondary)
            }
            if let place = job.location {
                Label(place, systemImage: "mappin.and.ellipse").font(.subheadline).foregroundStyle(.secondary)
            }
            if !crew.isEmpty { Label(crew, systemImage: "person.2").font(.subheadline).foregroundStyle(.secondary) }
            if job.late { Text("Atrasado").font(.subheadline.bold()).foregroundStyle(.red) }
        }
        .padding(.vertical, 4)
    }

    private var crew: String { [job.camera, job.editor].compactMap { $0 }.joined(separator: ", ") }

    private var when: String {
        [showDate ? Day.label(job.shootDate) : nil, job.shootTime].compactMap { $0 }.joined(separator: ", ")
    }
}

private struct Search: ViewModifier {
    let active: Bool
    @Binding var text: String

    func body(content: Content) -> some View {
        if active { content.searchable(text: $text, prompt: "Buscar trabajo") } else { content }
    }
}
