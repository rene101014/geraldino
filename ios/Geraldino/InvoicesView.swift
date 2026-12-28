import SwiftUI

struct Invoice: Decodable, Identifiable {
    let id: String
    let number: String
    let client: String
    let type: String
    let state: String
    let date: String
    let dueDate: String?
    let total: Double
    let balance: Double
    let currency: String
}

// Los nombres son los que usa el servidor: va y vuelve igual.
struct InvoiceDraft: Codable {
    struct Line: Codable, Identifiable {
        var id = UUID()
        var service_id = ""
        var description = ""
        var quantity = "1"
        var unit_price = ""
        var taxable = true

        enum CodingKeys: String, CodingKey { case service_id, description, quantity, unit_price, taxable }

        var amount: Double? {
            guard !unit_price.trimmed.isEmpty, let q = Money.parse(quantity), let p = Money.parse(unit_price), q > 0, p >= 0 else { return nil }
            return (q * p * 100).rounded() / 100
        }
    }

    var account_id = ""
    var quote_id: String?
    var ecf_type = "32"
    var currency = "DOP"
    var exchange_rate = ""
    var issue_date = Day.text(.now)
    var credit_days = 0
    var discount = ""
    var notes = ""
    var lines = [Line()]
}

struct InvoiceDetail: Decodable {
    struct Line: Decodable, Identifiable {
        let id: String
        let description: String
        let quantity: Double
        let unitPrice: Double
        let total: Double
    }

    let id: String
    let internalNumber: String?
    let ncf: String?
    let client: String
    let type: String
    let state: String
    let date: String
    let dueDate: String?
    let total: Double
    let balance: Double
    let currency: String
    let credit: Bool
    let subtotal: Double
    let discount: Double
    let tax: Double
    let rate: String
    let notes: String?
    let draft: InvoiceDraft?
    let url: URL?
    let whatsappUrl: URL?
    let lines: [Line]
    let payments: [FinancePayment]
}

private struct InvoiceList: Decodable { let invoices: [Invoice] }

struct InvoicesView: View {
    let me: Me
    @State private var search = ""
    @State private var creating = false
    @State private var opened: Route?

    var body: some View {
        Remote<InvoiceList, _>(path: "api/movil/finanzas/facturas") { list in
            let found = list.invoices.filter { $0.client.matches(search) || $0.number.matches(search) }
            if found.isEmpty {
                Text(list.invoices.isEmpty ? "Todavía no hay facturas." : "Sin resultados.").foregroundStyle(.secondary)
            }
            ForEach(found) { i in
                NavigationLink(value: Route.invoice(i.id)) {
                    MoneyRow(title: i.client, detail: "\(i.number), \(Day.label(i.date))", amount: i.total, currency: i.currency, state: i.state)
                }
            }
        }
        .searchable(text: $search, prompt: "Buscar factura")
        .navigationTitle("Facturas")
        .navigationDestination(item: $opened) { RouteScreen(route: $0, me: me) }
        .toolbar { Button("Nueva factura", systemImage: "plus") { creating = true } }
        .sheet(isPresented: $creating) {
            WithFinanceChoices { InvoiceForm(choices: $0, id: nil, draft: InvoiceDraft()) { opened = .invoice($0) } }
        }
    }
}

struct MoneyRow: View {
    let title: String
    let detail: String
    let amount: Double
    let currency: String
    let state: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.headline).lineLimit(2)
            Text(detail).font(.subheadline).foregroundStyle(.secondary)
            HStack {
                Text(Money.text(amount, currency)).font(.subheadline.weight(.semibold)).monospacedDigit()
                Spacer()
                StatusTag(label: state, status: state)
            }
        }
        .padding(.vertical, 2)
    }
}

struct InvoiceView: View {
    let id: String
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var sheet: Sheet?
    @State private var asking: Ask?

    private enum Sheet: Identifiable {
        case edit(InvoiceDraft), collect(InvoiceDetail), ncf(InvoiceDetail)
        var id: String {
            switch self {
            case .edit: "editar"
            case .collect: "cobrar"
            case .ncf: "comprobante"
            }
        }
    }

    private enum Ask { case issue, delete }
    private var path: String { "api/movil/finanzas/facturas/\(id)" }

    var body: some View {
        Remote<InvoiceDetail, _>(path: path, version: runner.version) { i in
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(i.internalNumber ?? "Borrador").font(.subheadline).foregroundStyle(.secondary)
                    Text(i.client).font(.title2.bold())
                    Text(Money.text(i.total, i.currency)).font(.title3.weight(.semibold)).monospacedDigit()
                    StatusTag(label: i.state, status: i.state)
                }
                .padding(.vertical, 4)
                LabeledContent("Tipo", value: i.type)
                if i.draft == nil { LabeledContent("Comprobante", value: i.ncf ?? "Sin comprobante") }
                LabeledContent("Fecha", value: Day.label(i.date))
                if i.balance > 0, i.draft == nil {
                    LabeledContent("Falta por cobrar", value: Money.text(i.balance, i.currency))
                    if let due = i.dueDate { LabeledContent("Vence", value: Day.label(due)) }
                }
            } footer: {
                if i.draft == nil, i.ncf == nil { Text("Mientras no tenga comprobante de la DGII, el papel dice que no tiene valor fiscal.") }
            }

            Section {
                if let draft = i.draft {
                    Button("Emitir factura", systemImage: "checkmark.seal") { asking = .issue }
                    Button("Editar borrador", systemImage: "pencil") { sheet = .edit(draft) }
                    Button("Borrar borrador", systemImage: "trash", role: .destructive) { asking = .delete }.foregroundStyle(.red)
                } else {
                    if !i.credit, i.balance > 0 { Button("Registrar cobro", systemImage: "banknote") { sheet = .collect(i) } }
                    if i.ncf == nil { Button("Anotar comprobante", systemImage: "number") { sheet = .ncf(i) } }
                    if let url = i.whatsappUrl { Link(destination: url) { Label("Enviar por WhatsApp", systemImage: "message") } }
                    if let url = i.url {
                        ShareLink(item: url) { Label("Compartir enlace", systemImage: "square.and.arrow.up") }
                        Link(destination: url) { Label("Ver como el cliente", systemImage: "eye") }
                    }
                }
            }
            .disabled(runner.busy)

            Section("Detalle") {
                ForEach(i.lines) { line in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(line.description)
                        HStack {
                            Text("\(Money.plain(line.quantity)) × \(Money.text(line.unitPrice, i.currency))").foregroundStyle(.secondary)
                            Spacer()
                            Text(Money.text(line.total, i.currency))
                        }
                        .font(.subheadline).monospacedDigit()
                    }
                }
                LabeledContent("Subtotal", value: Money.text(i.subtotal, i.currency))
                if i.discount > 0 { LabeledContent("Descuento", value: "-" + Money.text(i.discount, i.currency)) }
                LabeledContent("ITBIS", value: Money.text(i.tax, i.currency))
            }
            .monospacedDigit()
            if let notes = i.notes, !notes.isEmpty { Section("Notas") { Text(notes) } }

            if !i.payments.isEmpty {
                Section("Cobros") {
                    PaymentRows(payments: i.payments, currency: i.currency, busy: runner.busy) { payment in
                        runner.run { let _: Saved = try await session.post(path, ["action": "anular_cobro", "payment_id": payment]) }
                    }
                }
            }
        }
        .sheet(item: $sheet, onDismiss: runner.reload) { sheet in
            switch sheet {
            case .edit(let draft): WithFinanceChoices { InvoiceForm(choices: $0, id: id, draft: draft) { _ in } }
            case .collect(let i): WithFinanceChoices { CollectForm(choices: $0, invoice: i) }
            case .ncf(let i): NcfForm(invoice: i)
            }
        }
        .confirmationDialog(
            asking == .issue ? "¿Emitir esta factura?" : "¿Borrar este borrador?",
            isPresented: .init(get: { asking != nil }, set: { if !$0 { asking = nil } }),
            titleVisibility: .visible,
            presenting: asking
        ) { ask in
            if ask == .issue {
                Button("Emitir") { runner.run { let _: Saved = try await session.post(path, ["action": "emitir"]) } }
            } else {
                Button("Borrar", role: .destructive) {
                    runner.run(reload: false) {
                        let _: Saved = try await session.post(path, ["action": "borrar"])
                        dismiss()
                    }
                }
            }
        } message: { ask in
            Text(ask == .issue ? "Toma su número y ya no se puede cambiar. Para corregirla se hace una nota de crédito." : "No se puede deshacer.")
        }
        .navigationTitle("Factura")
        .navigationBarTitleDisplayMode(.inline)
        .notices(runner)
    }
}

private struct NcfForm: View {
    let invoice: InvoiceDetail
    @Environment(Session.self) private var session
    @State private var ncf = ""
    @State private var expires: Date?

    var body: some View {
        FormSheet(title: "Comprobante", ready: !ncf.trimmed.isEmpty, save: save) {
            Section {
                TextField("Número (e-NCF)", text: $ncf).textInputAutocapitalization(.characters).autocorrectionDisabled()
                OptionalDate(label: "Tiene vencimiento", date: $expires)
            } footer: {
                Text("Revísalo bien: después de guardarlo no se puede cambiar.")
            }
        }
    }

    private func save() async throws {
        let _: Saved = try await session.post(
            "api/movil/finanzas/facturas/\(invoice.id)",
            ["action": "comprobante", "ncf": ncf.trimmed, "ncf_expires": expires.map(Day.text) ?? ""]
        )
    }
}

private struct CollectForm: View {
    let choices: FinanceChoices
    let invoice: InvoiceDetail
    @Environment(Session.self) private var session
    @State private var amount: String
    @State private var date = Date.now
    @State private var deposit: String
    @State private var reference = ""
    @State private var rate: String
    @State private var isr = ""
    @State private var itbis = ""

    init(choices: FinanceChoices, invoice i: InvoiceDetail) {
        self.choices = choices
        invoice = i
        _amount = State(initialValue: Money.plain(i.balance))
        _deposit = State(initialValue: i.currency == "USD" ? "1103" : "1102")
        _rate = State(initialValue: i.rate)
    }

    var body: some View {
        FormSheet(title: "Registrar cobro", ready: [amount, isr, itbis].allSatisfy { Money.parse($0) != nil }, save: save) {
            Section {
                AmountField(label: "Monto recibido", text: $amount)
                DatePicker("Fecha", selection: $date, in: ...Date.now, displayedComponents: .date)
                Picker("Dónde entró", selection: $deposit) { ForEach(choices.deposits) { Text($0.name).tag($0.id) } }
                TextField("Referencia", text: $reference)
                if invoice.currency == "USD" { AmountField(label: "Tasa del dólar ese día", text: $rate) }
            } footer: {
                Text("Falta \(Money.text(invoice.balance, invoice.currency)).")
            }
            Section("Si el cliente retuvo impuestos") {
                AmountField(label: "ISR retenido", text: $isr)
                AmountField(label: "ITBIS retenido", text: $itbis)
            }
        }
    }

    private func save() async throws {
        let _: Saved = try await session.post("api/movil/finanzas/facturas/\(invoice.id)", [
            "action": "cobrar", "amount": amount, "paid_on": Day.text(date), "deposit_code": deposit, "reference": reference,
            "exchange_rate": invoice.currency == "USD" ? rate : "", "withheld_isr": isr, "withheld_itbis": itbis,
        ])
    }
}

struct InvoiceForm: View {
    let choices: FinanceChoices
    let id: String?
    @State var draft: InvoiceDraft
    let saved: (String) -> Void
    @Environment(Session.self) private var session

    var body: some View {
        FormSheet(title: id == nil ? "Nueva factura" : "Editar borrador", ready: ready, save: save) {
            Section {
                OptionPicker(label: "Cliente", none: "Elige", options: choices.clients.map { Option(id: $0.id, name: $0.name) }, selection: $draft.account_id)
                    .onChange(of: draft.account_id) { pickClient() }
                Picker("Comprobante", selection: $draft.ecf_type) { ForEach(choices.invoiceTypes) { Text($0.name).tag($0.id) } }
                DatePicker("Fecha", selection: day, displayedComponents: .date)
                Stepper("Días de crédito: \(draft.credit_days)", value: $draft.credit_days, in: 0...365, step: 5)
                CurrencyPicker(currency: $draft.currency).onChange(of: draft.currency) { reprice() }
                if draft.currency == "USD" { AmountField(label: "Tasa del dólar", text: $draft.exchange_rate) }
            }
            ForEach($draft.lines) { $line in
                Section("Línea \((draft.lines.firstIndex { $0.id == line.id } ?? 0) + 1)") {
                    OptionPicker(label: "Servicio", none: "Escribirlo a mano", options: services(line.service_id), selection: $line.service_id)
                        .onChange(of: line.service_id) { _, service in
                            guard let s = choices.services.first(where: { $0.id == service }) else { return }
                            line.description = s.name
                            line.taxable = s.taxable
                            line.unit_price = price(service)
                        }
                    TextField("Descripción", text: $line.description, axis: .vertical).lineLimit(1...5)
                    AmountField(label: "Cantidad", prompt: "1", text: $line.quantity)
                    AmountField(label: "Precio", text: $line.unit_price)
                    Toggle("Lleva ITBIS", isOn: $line.taxable)
                    if draft.lines.count > 1 {
                        Button("Quitar", role: .destructive) { draft.lines.removeAll { $0.id == line.id } }.foregroundStyle(.red)
                    }
                }
            }
            Section { Button("Agregar línea", systemImage: "plus") { draft.lines.append(.init()) } }
            Section {
                AmountField(label: "Descuento", text: $draft.discount)
                LabeledContent("Suma sin ITBIS", value: Money.text(subtotal, draft.currency)).monospacedDigit()
            } footer: {
                Text("Se guarda como borrador, con el ITBIS y el total ya calculados. Después la revisas y la emites.")
            }
            Section { TextField("Notas", text: $draft.notes, axis: .vertical).lineLimit(2...6) }
        }
    }

    private var day: Binding<Date> {
        .init(get: { Day.date(draft.issue_date) ?? .now }, set: { draft.issue_date = Day.text($0) })
    }
    private var subtotal: Double { draft.lines.compactMap(\.amount).reduce(0, +) - (Money.parse(draft.discount) ?? 0) }
    private var ready: Bool {
        !draft.account_id.isEmpty && Money.parse(draft.discount) != nil
            && draft.lines.allSatisfy { !$0.description.trimmed.isEmpty && $0.amount != nil }
    }

    private func services(_ current: String) -> [Option] {
        let list = choices.services.map { Option(id: $0.id, name: $0.name) }
        return current.isEmpty || list.contains { $0.id == current } ? list : list + [Option(id: current, name: "El que tenía")]
    }
    private func price(_ service: String) -> String {
        choices.price(of: service, for: draft.account_id, in: draft.currency).map(Money.plain) ?? ""
    }
    private func pickClient() {
        guard let c = choices.clients.first(where: { $0.id == draft.account_id }) else { return }
        draft.credit_days = c.creditDays
        draft.ecf_type = c.fiscal ? "31" : "32"
        reprice()
    }
    // Los servicios de la lista toman el precio del cliente y la moneda.
    private func reprice() {
        for i in draft.lines.indices where !draft.lines[i].service_id.isEmpty { draft.lines[i].unit_price = price(draft.lines[i].service_id) }
    }

    private func save() async throws {
        let reply: Saved = try await session.post(
            "api/movil/finanzas/facturas" + (id.map { "/\($0)" } ?? ""), ["action": "guardar", "draft": try draft.json()]
        )
        if id == nil, let new = reply.id { saved(new) }
    }
}
