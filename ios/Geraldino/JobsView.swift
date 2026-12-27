import SwiftUI

struct JobsView: View {
    let me: Me
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase
    @State private var jobs: [Job]?
    @State private var error: String?
    @State private var path: [String] = []
    @State private var creating = false

    var body: some View {
        NavigationStack(path: $path) {
            List {
                if let error { Text(error).foregroundStyle(.red) }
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
                NewJobView(me: me) { id in path = [id] }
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
        let all = jobs ?? []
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
        default:
            groups = [
                pick("Por aprobar", "en_revision"),
                pick("Solicitudes por confirmar", "solicitado", oldestFirst: true),
                pick("Por grabar", "programado", oldestFirst: true),
                pick("En edición", "en_edicion"),
                pick("Con el cliente", "en_cliente"),
                pick("Entregados", "entregado"),
                pick("Cancelados", "cancelado"),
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

private struct JobRow: View {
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
            if job.late { Text("Atrasado").font(.subheadline.bold()).foregroundStyle(.red) }
        }
        .padding(.vertical, 4)
    }

    private var when: String {
        [showDate ? Day.label(job.shootDate) : nil, job.shootTime].compactMap { $0 }.joined(separator: ", ")
    }
}
