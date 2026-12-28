import SwiftUI

struct Account: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let type: String
    let typeLabel: String
    let status: String
    let statusLabel: String
    let parentId: String?
    let contactName: String?
}

struct Project: Decodable, Identifiable {
    let id: String
    let title: String
    let description: String?
    let serviceId: String?
    let status: String
    let statusLabel: String
    let startDate: String?
    let dueDate: String?
    let budget: Double?
    let currency: String
    let notes: String?
    let galleries: [Option]

    static let statuses = [
        Option(id: "propuesta", name: "Propuesta"), Option(id: "en_progreso", name: "En progreso"),
        Option(id: "entregado", name: "Entregado"), Option(id: "cerrado", name: "Cerrado"),
        Option(id: "cancelado", name: "Cancelado"),
    ]
}

struct AccountDetail: Decodable {
    let id: String
    let name: String
    let type: String
    let typeLabel: String
    let status: String
    let statusLabel: String
    let contactName: String?
    let email: String?
    let phone: String?
    let whatsapp: String?
    let rnc: String?
    let address: String?
    let website: String?
    let notes: String?
    let parent: Option?
    let children: [Account]
    let projects: [Project]
    let quotes: [Quote]
    let jobs: [Job]
    let freeGalleries: [Option]
}

private struct AccountList: Decodable { let accounts: [Account] }

// Destinos a los que se llega desde la ficha de un cliente.
enum Route: Hashable {
    case account(String), quote(String), gallery(String), job(String), mail(String)
    case quotes, invoices, invoice(String), expenses, expense(String), suppliers, report606
}

struct RouteDestinations: ViewModifier {
    let me: Me

    func body(content: Content) -> some View {
        content.navigationDestination(for: Route.self) { RouteScreen(route: $0, me: me) }
    }
}

struct RouteScreen: View {
    let route: Route
    let me: Me

    var body: some View {
        switch route {
        case .account(let id): AccountView(id: id)
        case .quote(let id): QuoteView(id: id)
        case .gallery(let id): GalleryView(id: id)
        case .mail(let id): MailView(id: id)
        case .job(let id): JobDetailView(id: id, me: me)
        case .quotes: QuotesView(me: me)
        case .invoices: InvoicesView(me: me)
        case .invoice(let id): InvoiceView(id: id)
        case .expenses: ExpensesView(me: me)
        case .expense(let id): ExpenseView(id: id)
        case .suppliers: SuppliersView()
        case .report606: Report606View()
        }
    }
}

struct CRMView: View {
    let me: Me
    @State private var path: [Route] = []
    @State private var search = ""
    @State private var creating = false

    var body: some View {
        NavigationStack(path: $path) {
            Remote<AccountList, _>(path: "api/movil/crm") { list in
                let found = list.accounts.filter { $0.name.matches(search) || ($0.contactName ?? "").matches(search) }
                if found.isEmpty {
                    Text(list.accounts.isEmpty ? "Todavía no hay clientes." : "Sin resultados.").foregroundStyle(.secondary)
                }
                ForEach(groups(found, all: list.accounts), id: \.title) { group in
                    Section(group.title) {
                        ForEach(group.accounts) { account in
                            NavigationLink(value: Route.account(account.id)) { AccountRow(account: account) }
                        }
                    }
                }
            }
            .searchable(text: $search, prompt: "Buscar cliente")
            .navigationTitle("CRM")
            .modifier(RouteDestinations(me: me))
            .toolbar { Button("Nuevo cliente", systemImage: "plus") { creating = true } }
            .sheet(isPresented: $creating) {
                WithChoices { AccountForm(choices: $0, account: nil, parent: nil) { path = [.account($0)] } }
            }
        }
    }

    private struct Group { let title: String; let accounts: [Account] }

    // Cada agencia con sus clientes; al final, los particulares.
    private func groups(_ found: [Account], all: [Account]) -> [Group] {
        let agencies = all.filter { $0.type == "agencia" }.compactMap { agency -> Group? in
            let list = found.filter { $0.id == agency.id } + found.filter { $0.parentId == agency.id }
            return list.isEmpty ? nil : Group(title: agency.name, accounts: list)
        }
        let direct = found.filter { $0.type != "agencia" && $0.parentId == nil }
        return agencies + (direct.isEmpty ? [] : [Group(title: "Clientes directos", accounts: direct)])
    }
}

private struct AccountRow: View {
    let account: Account

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(account.name).font(.headline)
                if let contact = account.contactName { Text(contact).font(.subheadline).foregroundStyle(.secondary) }
                if account.type == "agencia" { Text("Agencia").font(.subheadline).foregroundStyle(.secondary) }
            }
            Spacer()
            if account.status != "activo" { StatusTag(label: account.statusLabel, status: account.status) }
        }
    }
}

struct AccountView: View {
    let id: String
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var sheet: Sheet?
    @State private var deleting: AccountDetail?
    @State private var deletingProject: Project?

    private enum Sheet: Identifiable {
        case edit(AccountDetail), child(String), quote(String), project(Project?)
        var id: String {
            switch self {
            case .edit: "edit"
            case .child: "child"
            case .quote: "quote"
            case .project(let p): "project-\(p?.id ?? "")"
            }
        }
    }

    var body: some View {
        Remote<AccountDetail, _>(path: "api/movil/crm/\(id)", version: runner.version) { a in
            header(a)
            contact(a)
            if a.type == "agencia" {
                Section("Clientes de la agencia") {
                    ForEach(a.children) { child in
                        NavigationLink(value: Route.account(child.id)) { Text(child.name) }
                    }
                    Button("Agregar cliente", systemImage: "plus") { sheet = .child(a.id) }
                }
            }
            Section("Trabajos") {
                ForEach(a.projects) { project($0, a) }
                Button("Nuevo trabajo", systemImage: "plus") { sheet = .project(nil) }
            }
            Section("Cotizaciones") {
                ForEach(a.quotes) { quote in
                    NavigationLink(value: Route.quote(quote.id)) { QuoteRow(quote: quote, showClient: false) }
                }
                Button("Nueva cotización", systemImage: "plus") { sheet = .quote(a.id) }
            }
            if !a.jobs.isEmpty {
                Section("Grabaciones") {
                    ForEach(a.jobs) { job in NavigationLink(value: Route.job(job.id)) { JobRow(job: job, showDate: true) } }
                }
            }
            if let notes = a.notes { Section("Notas") { Text(notes).textSelection(.enabled) } }
            Section {
                Button("Eliminar cliente", systemImage: "trash", role: .destructive) { deleting = a }.foregroundStyle(.red)
            }
        }
        .sheet(item: $sheet, onDismiss: runner.reload) { form($0) }
        .confirmationDialog(
            "¿Eliminar a \(deleting?.name ?? "")?",
            isPresented: .init(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
            titleVisibility: .visible, presenting: deleting
        ) { _ in
            Button("Eliminar", role: .destructive) {
                runner.run(reload: false) {
                    let _: Saved = try await session.post("api/movil/crm/\(id)", ["action": "borrar"])
                    dismiss()
                }
            }
        } message: { a in
            Text(a.type == "agencia"
                ? "Se borran también sus clientes y todos sus trabajos. No se puede deshacer."
                : "Se borran también sus trabajos. No se puede deshacer.")
        }
        .confirmationDialog(
            "¿Eliminar este trabajo?",
            isPresented: .init(get: { deletingProject != nil }, set: { if !$0 { deletingProject = nil } }),
            titleVisibility: .visible, presenting: deletingProject
        ) { p in
            Button("Eliminar", role: .destructive) { change(p, ["action": "borrar"]) }
        } message: { Text("\($0.title). No se puede deshacer.") }
        .navigationBarTitleDisplayMode(.inline)
        .notices(runner)
    }

    @ViewBuilder private func header(_ a: AccountDetail) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text(a.name).font(.title2.bold())
                if let person = a.contactName { Text(person).foregroundStyle(.secondary) }
                HStack {
                    StatusTag(label: a.statusLabel, status: a.status)
                    Text(a.parent.map { "Cliente de \($0.name)" } ?? a.typeLabel).font(.subheadline).foregroundStyle(.secondary)
                }
            }
            .padding(.vertical, 4)
            Button("Editar datos", systemImage: "pencil") { sheet = .edit(a) }
        }
    }

    @ViewBuilder private func contact(_ a: AccountDetail) -> some View {
        let chat = a.whatsapp ?? a.phone
        if [a.email, a.phone, chat, a.address, a.website, a.rnc].contains(where: { $0 != nil }) {
            Section("Contacto") {
                if let chat, let url = Contact.whatsapp(chat) { Link(destination: url) { Label("WhatsApp \(chat)", systemImage: "message") } }
                if let phone = a.phone, let url = Contact.call(phone) { Link(destination: url) { Label("Llamar \(phone)", systemImage: "phone") } }
                if let email = a.email, let url = URL(string: "mailto:\(email)") { Link(destination: url) { Label(email, systemImage: "envelope") } }
                if let site = a.website, let url = URL(string: site), url.scheme?.hasPrefix("http") == true {
                    Link(destination: url) { Label(site, systemImage: "globe").lineLimit(1) }
                }
                if let address = a.address { Label(address, systemImage: "mappin.and.ellipse").textSelection(.enabled) }
                if let rnc = a.rnc { LabeledContent("RNC", value: rnc) }
            }
        }
    }

    private func project(_ p: Project, _ a: AccountDetail) -> some View {
        DisclosureGroup {
            Picker("Estado", selection: .init(get: { p.status }, set: { change(p, ["action": "estado", "status": $0]) })) {
                ForEach(Project.statuses) { Text($0.name).tag($0.id) }
            }
            if let start = p.startDate { LabeledContent("Inicio", value: Day.label(start)) }
            if let due = p.dueDate { LabeledContent("Entrega", value: Day.label(due)) }
            if let text = p.description { Text(text) }
            if let notes = p.notes { Text(notes).foregroundStyle(.secondary) }
            ForEach(p.galleries) { g in
                NavigationLink(value: Route.gallery(g.id)) { Label(g.name, systemImage: "photo.on.rectangle") }
                    .swipeActions {
                        Button("Desenlazar") { change(p, ["action": "soltar_galeria", "gallery_id": g.id]) }
                    }
            }
            if !a.freeGalleries.isEmpty {
                Menu {
                    ForEach(a.freeGalleries) { g in
                        Button(g.name) { change(p, ["action": "enlazar_galeria", "gallery_id": g.id]) }
                    }
                } label: { Label("Enlazar galería", systemImage: "link") }
            }
            Button("Editar trabajo", systemImage: "pencil") { sheet = .project(p) }
            Button("Eliminar trabajo", systemImage: "trash", role: .destructive) { deletingProject = p }.foregroundStyle(.red)
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                Text(p.title).font(.headline)
                HStack {
                    StatusTag(label: p.statusLabel, status: p.status)
                    if let budget = p.budget { Text(Money.text(budget, p.currency)).font(.subheadline).foregroundStyle(.secondary) }
                }
            }
        }
        .disabled(runner.busy)
    }

    @ViewBuilder private func form(_ sheet: Sheet) -> some View {
        WithChoices { choices in
            switch sheet {
            case .edit(let a): AccountForm(choices: choices, account: a, parent: nil) { _ in }
            case .child(let parent): AccountForm(choices: choices, account: nil, parent: parent) { _ in }
            case .quote(let account): QuoteForm(choices: choices, quote: nil, account: account) { _ in }
            case .project(let p): ProjectForm(choices: choices, account: id, project: p)
            }
        }
    }

    private func change(_ p: Project, _ body: [String: Any]) {
        runner.run {
            let _: Saved = try await session.post("api/movil/proyectos/\(p.id)", body)
        }
    }
}

enum Contact {
    static func whatsapp(_ phone: String) -> URL? {
        let digits = phone.filter(\.isNumber)
        return digits.isEmpty ? nil : URL(string: "https://wa.me/\(digits.count == 10 ? "1" + digits : digits)")
    }

    static func call(_ phone: String) -> URL? {
        let digits = phone.filter { $0.isNumber || $0 == "+" }
        return digits.isEmpty ? nil : URL(string: "tel:\(digits)")
    }
}

private struct AccountForm: View {
    let choices: Choices
    let account: AccountDetail?
    let saved: (String) -> Void
    @Environment(Session.self) private var session
    @State private var f: [String: String]

    init(choices: Choices, account: AccountDetail?, parent: String?, saved: @escaping (String) -> Void) {
        self.choices = choices
        self.account = account
        self.saved = saved
        let a = account
        _f = State(initialValue: [
            "type": a?.type ?? "particular", "parent_id": a?.parent?.id ?? parent ?? "", "status": a?.status ?? "activo",
            "name": a?.name ?? "", "contact_name": a?.contactName ?? "", "email": a?.email ?? "",
            "phone": a?.phone ?? "", "whatsapp": a?.whatsapp ?? "", "rnc": a?.rnc ?? "",
            "address": a?.address ?? "", "website_url": a?.website ?? "", "notes": a?.notes ?? "",
        ])
    }

    var body: some View {
        FormSheet(title: account == nil ? "Nuevo cliente" : "Editar cliente", ready: !text("name").wrappedValue.trimmed.isEmpty) {
            var body = f.mapValues(\.trimmed)
            if body["type"] == "agencia" { body["parent_id"] = "" }
            if let site = body["website_url"], !site.isEmpty, !site.contains("://") { body["website_url"] = "https://" + site }
            if account != nil { body["action"] = "guardar" }
            let reply: Saved = try await session.post(account.map { "api/movil/crm/\($0.id)" } ?? "api/movil/crm", body)
            if let id = reply.id { saved(id) }
        } fields: {
            Section {
                TextField("Nombre", text: text("name"))
                Picker("Tipo", selection: text("type")) {
                    Text("Particular").tag("particular")
                    Text("Agencia").tag("agencia")
                }
                if f["type"] != "agencia", !choices.agencies.isEmpty {
                    OptionPicker(label: "Agencia", none: "Ninguna", options: choices.agencies.filter { $0.id != account?.id }, selection: text("parent_id"))
                }
                Picker("Estado", selection: text("status")) {
                    Text("Activo").tag("activo")
                    Text("Prospecto").tag("prospecto")
                    Text("Inactivo").tag("inactivo")
                }
            }
            Section("Contacto") {
                TextField("Persona de contacto", text: text("contact_name")).textContentType(.name)
                TextField("WhatsApp", text: text("whatsapp")).keyboardType(.phonePad)
                TextField("Teléfono", text: text("phone")).keyboardType(.phonePad)
                TextField("Correo", text: text("email")).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Página web", text: text("website_url")).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Dirección", text: text("address"))
                TextField("RNC", text: text("rnc")).keyboardType(.numbersAndPunctuation)
            }
            Section("Notas") { TextField("Notas", text: text("notes"), axis: .vertical).lineLimit(3...8) }
        }
    }

    private func text(_ key: String) -> Binding<String> {
        .init(get: { f[key] ?? "" }, set: { f[key] = $0 })
    }
}

private struct ProjectForm: View {
    let choices: Choices
    let account: String
    let project: Project?
    @Environment(Session.self) private var session
    @State private var title: String
    @State private var description: String
    @State private var service: String
    @State private var status: String
    @State private var start: Date?
    @State private var due: Date?
    @State private var budget: String
    @State private var currency: String
    @State private var notes: String

    init(choices: Choices, account: String, project p: Project?) {
        self.choices = choices
        self.account = account
        project = p
        _title = State(initialValue: p?.title ?? "")
        _description = State(initialValue: p?.description ?? "")
        _service = State(initialValue: p?.serviceId ?? "")
        _status = State(initialValue: p?.status ?? "propuesta")
        _start = State(initialValue: p?.startDate.flatMap(Day.date))
        _due = State(initialValue: p?.dueDate.flatMap(Day.date))
        _budget = State(initialValue: p?.budget.map(Money.plain) ?? "")
        _currency = State(initialValue: p?.currency ?? "DOP")
        _notes = State(initialValue: p?.notes ?? "")
    }

    var body: some View {
        FormSheet(title: project == nil ? "Nuevo trabajo" : "Editar trabajo", ready: !title.trimmed.isEmpty && Money.parse(budget) != nil) {
            let body = [
                "action": "guardar", "account_id": account, "title": title.trimmed, "description": description,
                "service_id": service, "status": status, "start_date": start.map(Day.text) ?? "",
                "due_date": due.map(Day.text) ?? "", "currency": currency, "notes": notes,
                "budget_amount": budget.trimmed.isEmpty ? "" : Money.plain(Money.parse(budget) ?? 0),
            ]
            let _: Saved = try await session.post(project.map { "api/movil/proyectos/\($0.id)" } ?? "api/movil/proyectos", body)
        } fields: {
            Section {
                TextField("Título", text: $title)
                Picker("Estado", selection: $status) { ForEach(Project.statuses) { Text($0.name).tag($0.id) } }
                OptionPicker(label: "Servicio", none: "Ninguno", options: serviceOptions, selection: $service)
            }
            Section("Presupuesto") {
                TextField("Monto", text: $budget).keyboardType(.decimalPad)
                CurrencyPicker(currency: $currency)
            }
            Section("Fechas") {
                OptionalDate(label: "Inicio", date: $start)
                OptionalDate(label: "Entrega", date: $due)
            }
            Section("Detalles") {
                TextField("Descripción", text: $description, axis: .vertical).lineLimit(2...8)
                TextField("Notas", text: $notes, axis: .vertical).lineLimit(2...8)
            }
        }
    }

    // Un servicio ya oculto en la web se conserva al editar.
    private var serviceOptions: [Option] {
        service.isEmpty || choices.services.contains { $0.id == service }
            ? choices.services : choices.services + [Option(id: service, name: "El que tenía")]
    }
}

struct CurrencyPicker: View {
    @Binding var currency: String

    var body: some View {
        Picker("Moneda", selection: $currency) {
            Text("Pesos (RD$)").tag("DOP")
            Text("Dólares (US$)").tag("USD")
        }
    }
}
