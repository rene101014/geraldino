import SwiftUI

struct Quote: Decodable, Identifiable {
    let id: String
    let number: String
    let title: String
    let clientName: String?
    let status: String
    let statusLabel: String
    let total: Double
    let currency: String
    let validUntil: String?
}

struct QuoteDetail: Decodable, Identifiable {
    struct Item: Decodable, Identifiable {
        let id: String
        let serviceId: String?
        let description: String
        let quantity: Double
        let unitPrice: Double
        let total: Double
    }

    let id: String
    let number: String
    let title: String
    let accountId: String?
    let clientName: String?
    let clientEmail: String?
    let status: String
    let statusLabel: String
    let currency: String
    let validUntil: String?
    let taxEnabled: Bool
    let taxRate: Double
    let discount: Double
    let subtotal: Double
    let taxAmount: Double
    let total: Double
    let notes: String?
    let terms: String?
    let projectId: String?
    let url: URL
    let whatsappUrl: URL?
    let statuses: [Option]
    let items: [Item]
}

private struct QuoteList: Decodable { let quotes: [Quote] }

struct QuotesView: View {
    let me: Me
    @State private var path: [Route] = []
    @State private var search = ""
    @State private var creating = false

    private static let sections = [
        ("enviada", "Esperando respuesta"), ("borrador", "Borradores"), ("aceptada", "Aceptadas"),
        ("rechazada", "Rechazadas"), ("vencida", "Vencidas"),
    ]

    var body: some View {
        NavigationStack(path: $path) {
            Remote<QuoteList, _>(path: "api/movil/cotizaciones") { list in
                let found = list.quotes.filter { $0.title.matches(search) || ($0.clientName ?? "").matches(search) || $0.number.matches(search) }
                if found.isEmpty {
                    Text(list.quotes.isEmpty ? "Todavía no hay cotizaciones." : "Sin resultados.").foregroundStyle(.secondary)
                }
                ForEach(Self.sections, id: \.0) { status, title in
                    let group = found.filter { $0.status == status }
                    if !group.isEmpty {
                        Section(title) {
                            ForEach(group) { quote in
                                NavigationLink(value: Route.quote(quote.id)) { QuoteRow(quote: quote, showClient: true) }
                            }
                        }
                    }
                }
            }
            .searchable(text: $search, prompt: "Buscar cotización")
            .navigationTitle("Cotizaciones")
            .modifier(RouteDestinations(me: me))
            .toolbar { Button("Nueva cotización", systemImage: "plus") { creating = true } }
            .sheet(isPresented: $creating) {
                WithChoices { QuoteForm(choices: $0, quote: nil, account: nil) { path = [.quote($0)] } }
            }
        }
    }
}

struct QuoteRow: View {
    let quote: Quote
    let showClient: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(quote.title).font(.headline).lineLimit(2)
            if showClient, let client = quote.clientName { Text(client).font(.subheadline).foregroundStyle(.secondary) }
            HStack {
                Text(Money.text(quote.total, quote.currency)).font(.subheadline.weight(.semibold)).monospacedDigit()
                Spacer()
                if showClient { Text(quote.number).font(.caption).foregroundStyle(.secondary) }
                else { StatusTag(label: quote.statusLabel, status: quote.status) }
            }
        }
        .padding(.vertical, 2)
    }
}

struct QuoteView: View {
    let id: String
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var editing: QuoteDetail?
    @State private var deleting = false

    var body: some View {
        Remote<QuoteDetail, _>(path: "api/movil/cotizaciones/\(id)", version: runner.version) { q in
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(q.number).font(.subheadline).foregroundStyle(.secondary)
                    Text(q.title).font(.title2.bold())
                    if let client = q.clientName { Text(client).foregroundStyle(.secondary) }
                    Text(Money.text(q.total, q.currency)).font(.title3.weight(.semibold)).monospacedDigit()
                }
                .padding(.vertical, 4)
                Picker("Estado", selection: .init(get: { q.status }, set: { status in
                    runner.run {
                        let _: Saved = try await session.post("api/movil/cotizaciones/\(id)", ["action": "estado", "status": status])
                    }
                })) {
                    ForEach(q.statuses) { Text($0.name).tag($0.id) }
                }
                .disabled(runner.busy)
                if let until = q.validUntil { LabeledContent("Válida hasta", value: Day.label(until)) }
            }
            Section {
                if let url = q.whatsappUrl { Link(destination: url) { Label("Enviar por WhatsApp", systemImage: "message") } }
                ShareLink(item: q.url) { Label("Compartir enlace", systemImage: "square.and.arrow.up") }
                Link(destination: q.url) { Label("Ver como el cliente", systemImage: "eye") }
            } header: {
                Text("Enviar al cliente")
            } footer: {
                if q.status == "borrador" { Text("Cuando la mandes, cambia el estado a Enviada.") }
            }
            Section("Detalle") {
                ForEach(q.items) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.description)
                        HStack {
                            Text("\(Money.plain(item.quantity)) × \(Money.text(item.unitPrice, q.currency))").foregroundStyle(.secondary)
                            Spacer()
                            Text(Money.text(item.total, q.currency))
                        }
                        .font(.subheadline).monospacedDigit()
                    }
                }
            }
            Section { Totals(subtotal: q.subtotal, discount: q.discount, tax: q.taxEnabled ? q.taxAmount : nil, rate: q.taxRate, total: q.total, currency: q.currency) }
            if let notes = q.notes { Section("Notas") { Text(notes) } }
            if let terms = q.terms { Section("Condiciones") { Text(terms) } }
            Section {
                Button("Editar cotización", systemImage: "pencil") { editing = q }
                if let account = q.accountId {
                    if q.projectId == nil {
                        Button("Convertir en trabajo", systemImage: "briefcase") {
                            runner.run {
                                let _: Saved = try await session.post("api/movil/cotizaciones/\(id)", ["action": "convertir"])
                                runner.notice = "Trabajo creado en la ficha del cliente."
                            }
                        }
                    }
                    NavigationLink(value: Route.account(account)) { Label("Ficha del cliente", systemImage: "person") }
                }
                Button("Eliminar cotización", systemImage: "trash", role: .destructive) { deleting = true }.foregroundStyle(.red)
            }
            .disabled(runner.busy)
        }
        .sheet(item: $editing, onDismiss: runner.reload) { q in
            WithChoices { QuoteForm(choices: $0, quote: q, account: nil) { _ in } }
        }
        .confirmationDialog("¿Eliminar esta cotización?", isPresented: $deleting, titleVisibility: .visible) {
            Button("Eliminar", role: .destructive) {
                runner.run(reload: false) {
                    let _: Saved = try await session.post("api/movil/cotizaciones/\(id)", ["action": "borrar"])
                    dismiss()
                }
            }
        } message: { Text("El enlace del cliente deja de funcionar. No se puede deshacer.") }
        .navigationTitle("Cotización")
        .navigationBarTitleDisplayMode(.inline)
        .notices(runner)
    }
}

private struct Totals: View {
    let subtotal: Double
    let discount: Double
    let tax: Double?
    let rate: Double
    let total: Double
    let currency: String

    var body: some View {
        Group {
            LabeledContent("Subtotal", value: Money.text(subtotal, currency))
            if discount > 0 { LabeledContent("Descuento", value: "-" + Money.text(discount, currency)) }
            if let tax { LabeledContent("ITBIS (\(Money.plain(rate))%)", value: Money.text(tax, currency)) }
            LabeledContent("Total") { Text(Money.text(total, currency)).bold().foregroundStyle(.primary) }
        }
        .monospacedDigit()
    }
}

struct QuoteForm: View {
    private struct Line: Identifiable {
        let id = UUID()
        var service = ""
        var description = ""
        var quantity = "1"
        var price = ""

        var amounts: (Double, Double)? {
            guard let q = Money.parse(quantity), let p = Money.parse(price), q > 0, p >= 0 else { return nil }
            return (q, p)
        }
    }

    let choices: Choices
    let quote: QuoteDetail?
    let saved: (String) -> Void
    @Environment(Session.self) private var session
    @State private var title: String
    @State private var account: String
    @State private var clientName: String
    @State private var clientEmail: String
    @State private var currency: String
    @State private var taxed: Bool
    @State private var rate: String
    @State private var discount: String
    @State private var until: Date?
    @State private var notes: String
    @State private var terms: String
    @State private var lines: [Line]

    init(choices: Choices, quote q: QuoteDetail?, account: String?, saved: @escaping (String) -> Void) {
        self.choices = choices
        quote = q
        self.saved = saved
        let preset = choices.accounts.first { $0.id == account }
        _title = State(initialValue: q?.title ?? "")
        _account = State(initialValue: q?.accountId ?? account ?? "")
        _clientName = State(initialValue: q?.clientName ?? preset?.name ?? "")
        _clientEmail = State(initialValue: q?.clientEmail ?? preset?.email ?? "")
        _currency = State(initialValue: q?.currency ?? "DOP")
        _taxed = State(initialValue: q?.taxEnabled ?? true)
        _rate = State(initialValue: Money.plain(q?.taxRate ?? 18))
        _discount = State(initialValue: q.map { $0.discount > 0 ? Money.plain($0.discount) : "" } ?? "")
        _until = State(initialValue: q?.validUntil.flatMap(Day.date))
        _notes = State(initialValue: q?.notes ?? "")
        _terms = State(initialValue: q?.terms ?? "")
        _lines = State(initialValue: q?.items.map {
            Line(service: $0.serviceId ?? "", description: $0.description, quantity: Money.plain($0.quantity), price: Money.plain($0.unitPrice))
        } ?? [Line()])
    }

    var body: some View {
        FormSheet(title: quote == nil ? "Nueva cotización" : "Editar cotización", ready: ready, save: save) {
            Section {
                TextField("Título", text: $title)
                OptionPicker(label: "Cliente del CRM", none: "Ninguno", options: choices.accountOptions, selection: $account)
                    .onChange(of: account) { old, new in fill(from: old, to: new) }
                TextField("Nombre en la cotización", text: $clientName)
                TextField("Correo del cliente", text: $clientEmail).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
            }
            ForEach($lines) { $line in
                Section {
                    TextField("Descripción", text: $line.description, axis: .vertical).lineLimit(1...5)
                    OptionPicker(label: "Servicio", none: "Ninguno", options: services(line.service), selection: $line.service)
                        .onChange(of: line.service) { _, id in
                            if line.description.isEmpty { line.description = choices.services.first { $0.id == id }?.name ?? "" }
                        }
                    LabeledContent("Cantidad") { TextField("1", text: $line.quantity).keyboardType(.decimalPad).multilineTextAlignment(.trailing) }
                    LabeledContent("Precio") { TextField("0", text: $line.price).keyboardType(.decimalPad).multilineTextAlignment(.trailing) }
                    if lines.count > 1 {
                        Button("Quitar", role: .destructive) { lines.removeAll { $0.id == line.id } }.foregroundStyle(.red)
                    }
                } header: {
                    Text("Ítem \((lines.firstIndex { $0.id == line.id } ?? 0) + 1)")
                }
            }
            Section { Button("Agregar ítem", systemImage: "plus") { lines.append(Line()) } }
            Section("Totales") {
                CurrencyPicker(currency: $currency)
                LabeledContent("Descuento") { TextField("0", text: $discount).keyboardType(.decimalPad).multilineTextAlignment(.trailing) }
                Toggle("Cobrar ITBIS", isOn: $taxed)
                if taxed { LabeledContent("ITBIS %") { TextField("18", text: $rate).keyboardType(.decimalPad).multilineTextAlignment(.trailing) } }
                Totals(subtotal: subtotal, discount: Money.parse(discount) ?? 0, tax: taxed ? tax : nil, rate: Money.parse(rate) ?? 0, total: base + (taxed ? tax : 0), currency: currency)
            }
            Section { OptionalDate(label: "Fecha límite", date: $until) }
            Section("Notas y condiciones") {
                TextField("Notas", text: $notes, axis: .vertical).lineLimit(2...8)
                TextField("Condiciones", text: $terms, axis: .vertical).lineLimit(2...8)
            }
        }
    }

    // Vista previa: el total que vale lo calcula el servidor al guardar.
    private func cents(_ n: Double) -> Double { (n * 100).rounded() / 100 }
    private var subtotal: Double { cents(lines.compactMap(\.amounts).reduce(0) { $0 + $1.0 * $1.1 }) }
    private var base: Double { max(0, cents(subtotal - (Money.parse(discount) ?? 0))) }
    private var tax: Double { cents(base * (Money.parse(rate) ?? 0) / 100) }

    private var ready: Bool {
        !title.trimmed.isEmpty && Money.parse(discount) != nil && Money.parse(rate) != nil
            && lines.allSatisfy { !$0.description.trimmed.isEmpty && $0.amounts != nil }
    }

    private func services(_ current: String) -> [Option] {
        current.isEmpty || choices.services.contains { $0.id == current }
            ? choices.services : choices.services + [Option(id: current, name: "El que tenía")]
    }

    // Completa los datos del cliente sin pisar lo que se escribió a mano.
    private func fill(from old: String, to new: String) {
        let before = choices.accounts.first { $0.id == old }
        guard let after = choices.accounts.first(where: { $0.id == new }) else { return }
        if clientName.isEmpty || clientName == before?.name { clientName = after.name }
        if clientEmail.isEmpty || clientEmail == before?.email { clientEmail = after.email ?? "" }
    }

    private func save() async throws {
        let body: [String: Any] = [
            "action": "guardar", "title": title.trimmed, "account_id": account, "client_name": clientName,
            "client_email": clientEmail.trimmed, "currency": currency, "tax_enabled": taxed,
            "tax_rate": Money.parse(rate) ?? 0, "discount": Money.parse(discount) ?? 0,
            "valid_until": until.map(Day.text) ?? "", "notes": notes, "terms": terms,
            "items": lines.map { line -> [String: Any] in
                let (quantity, price) = line.amounts ?? (1, 0)
                return ["service_id": line.service, "description": line.description.trimmed, "quantity": quantity, "unit_price": price]
            },
        ]
        let reply: Saved = try await session.post(quote.map { "api/movil/cotizaciones/\($0.id)" } ?? "api/movil/cotizaciones", body)
        if let id = reply.id { saved(id) }
    }
}
