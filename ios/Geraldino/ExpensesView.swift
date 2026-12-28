import SwiftUI

struct Expense: Decodable, Identifiable {
    let id: String
    let supplier: String
    let description: String
    let ncf: String?
    let state: String
    let date: String
    let total: Double
    let currency: String
}

struct ExpenseDetail: Decodable {
    let id: String
    let number: String
    let supplier: String
    let description: String
    let ncf: String?
    let state: String
    let date: String
    let dueDate: String
    let total: Double
    let balance: Double
    let currency: String
    let taxId: String?
    let account: String
    let bankInfo: String?
    let net: Double
    let tax: Double
    let otherCharges: Double
    let rate: String
    let withholds: Bool
    let netLeft: Double
    let taxLeft: Double
    let canVoid: Bool
    let payments: [FinancePayment]
}

private struct ExpenseList: Decodable { let expenses: [Expense] }

struct ExpensesView: View {
    let me: Me
    @State private var search = ""
    @State private var creating = false
    @State private var opened: Route?

    var body: some View {
        Remote<ExpenseList, _>(path: "api/movil/finanzas/gastos") { list in
            let found = list.expenses.filter { $0.supplier.matches(search) || $0.description.matches(search) || ($0.ncf ?? "").matches(search) }
            if found.isEmpty {
                Text(list.expenses.isEmpty ? "Todavía no hay gastos." : "Sin resultados.").foregroundStyle(.secondary)
            }
            ForEach(found) { e in
                NavigationLink(value: Route.expense(e.id)) {
                    MoneyRow(title: e.description, detail: "\(e.supplier), \(Day.label(e.date))", amount: e.total, currency: e.currency, state: e.state)
                }
            }
        }
        .searchable(text: $search, prompt: "Buscar gasto")
        .navigationTitle("Gastos")
        .navigationDestination(item: $opened) { RouteScreen(route: $0, me: me) }
        .toolbar { Button("Registrar gasto", systemImage: "plus") { creating = true } }
        .sheet(isPresented: $creating) {
            WithFinanceChoices { ExpenseForm(choices: $0) { opened = .expense($0) } }
        }
    }
}

struct ExpenseView: View {
    let id: String
    @Environment(Session.self) private var session
    @State private var runner = Runner()
    @State private var paying = false
    @State private var voiding = false

    private var path: String { "api/movil/finanzas/gastos/\(id)" }

    var body: some View {
        Remote<ExpenseDetail, _>(path: path, version: runner.version) { e in
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(e.number).font(.subheadline).foregroundStyle(.secondary)
                    Text(e.description).font(.title2.bold())
                    Text(e.supplier).foregroundStyle(.secondary)
                    Text(Money.text(e.total, e.currency)).font(.title3.weight(.semibold)).monospacedDigit()
                    StatusTag(label: e.state, status: e.state)
                }
                .padding(.vertical, 4)
                if e.balance > 0 {
                    LabeledContent("Se debe", value: Money.text(e.balance, e.currency))
                    LabeledContent("Vence", value: Day.label(e.dueDate))
                }
            }
            if e.balance > 0 {
                Section {
                    Button("Registrar pago", systemImage: "banknote") { paying = true }.disabled(runner.busy)
                } footer: {
                    if let bank = e.bankInfo { Text(bank).textSelection(.enabled) }
                }
                .sheet(isPresented: $paying, onDismiss: runner.reload) {
                    WithFinanceChoices { PayForm(choices: $0, expense: e) }
                }
            }
            Section("Detalle") {
                LabeledContent("Comprobante", value: e.ncf ?? "Sin comprobante")
                if let tax = e.taxId { LabeledContent("RNC o cédula", value: tax) }
                LabeledContent("Fecha", value: Day.label(e.date))
                LabeledContent("Cuenta", value: e.account)
                LabeledContent("Sin impuestos", value: Money.text(e.net, e.currency))
                if e.tax > 0 { LabeledContent("ITBIS", value: Money.text(e.tax, e.currency)) }
                if e.otherCharges > 0 { LabeledContent("Propina y otros", value: Money.text(e.otherCharges, e.currency)) }
            }
            if !e.payments.isEmpty {
                Section("Pagos") {
                    PaymentRows(payments: e.payments, currency: e.currency, busy: runner.busy) { payment in
                        runner.run { let _: Saved = try await session.post(path, ["action": "anular_pago", "payment_id": payment]) }
                    }
                }
            }
            if e.canVoid {
                Section {
                    Button("Anular gasto", systemImage: "xmark.circle", role: .destructive) { voiding = true }.foregroundStyle(.red).disabled(runner.busy)
                }
            }
        }
        .confirmationDialog("¿Anular este gasto?", isPresented: $voiding, titleVisibility: .visible) {
            Button("Sí, anular", role: .destructive) { runner.run { let _: Saved = try await session.post(path, ["action": "anular"]) } }
        } message: { Text("Para corregir un error, anúlalo y regístralo de nuevo.") }
        .navigationTitle("Gasto")
        .navigationBarTitleDisplayMode(.inline)
        .notices(runner)
    }
}

// Un pago con sus retenciones. Las tasas las manda el servidor; aquí solo se
// calculan para llenar los campos, que se pueden cambiar.
struct PaymentDraft {
    var date = Date.now
    var amount = ""
    var isr = ""
    var itbis = ""
    var isrType: String?
    /// "" falta elegir, "no" no se retiene.
    var withholding = "no"
    var rate = ""
    var source = "1102"
    var reference = ""

    private func cents(_ n: Double) -> Double { (n * 100).rounded() / 100 }

    mutating func cover(due: Double, net: Double, tax: Double, _ list: [FinanceChoices.Withholding]) {
        let w = list.first { $0.id == withholding }
        let held = (w.map { cents(net * $0.rate) } ?? 0, w == nil ? 0 : tax)
        isr = held.0 > 0 ? Money.plain(held.0) : ""
        itbis = held.1 > 0 ? Money.plain(held.1) : ""
        isrType = w?.type
        amount = Money.plain(max(0, cents(due - held.0 - held.1)))
    }

    var ready: Bool { !withholding.isEmpty && [amount, isr, itbis].allSatisfy { Money.parse($0) != nil } }

    func body(usd: Bool) -> [String: Any] {
        let type: Any = (Money.parse(isr) ?? 0) > 0 ? isrType ?? NSNull() : NSNull()
        return [
            "paid_on": Day.text(date), "amount": amount, "withheld_isr": isr, "withheld_itbis": itbis, "isr_type": type,
            "exchange_rate": usd ? rate : "", "source_code": source, "reference": reference,
        ]
    }
}

private struct PaymentFields: View {
    let choices: FinanceChoices
    @Binding var payment: PaymentDraft
    let person: Bool
    let currency: String
    let due: Double
    let net: Double
    let tax: Double

    var body: some View {
        if person {
            Section {
                Picker("Retención", selection: .init(get: { payment.withholding }, set: {
                    payment.withholding = $0
                    payment.cover(due: due, net: net, tax: tax, choices.withholdings)
                })) {
                    Text("Elige").tag("")
                    ForEach(choices.withholdings) { Text($0.name).tag($0.id) }
                    Text("No retener").tag("no")
                }
                if !payment.withholding.isEmpty, payment.withholding != "no" {
                    AmountField(label: "ISR retenido", text: $payment.isr)
                    AmountField(label: "ITBIS retenido", text: $payment.itbis)
                }
            } footer: {
                Text("A una persona física la empresa le retiene y se lo paga a la DGII. Si hay duda, pregúntale al contador.")
            }
        }
        Section {
            AmountField(label: "Monto pagado", text: $payment.amount)
            DatePicker("Fecha del pago", selection: $payment.date, in: ...Date.now, displayedComponents: .date)
            Picker("De dónde salió", selection: $payment.source) { ForEach(choices.sources) { Text($0.name).tag($0.id) } }
            if currency == "USD" { AmountField(label: "Tasa del dólar ese día", text: $payment.rate) }
            TextField("Referencia", text: $payment.reference)
        } footer: {
            Text("Se deben \(Money.text(due, currency)).")
        }
    }
}

private struct PayForm: View {
    let choices: FinanceChoices
    let expense: ExpenseDetail
    @Environment(Session.self) private var session
    @State private var payment: PaymentDraft

    init(choices: FinanceChoices, expense e: ExpenseDetail) {
        self.choices = choices
        expense = e
        var p = PaymentDraft()
        p.withholding = e.withholds ? "" : "no"
        p.rate = e.rate
        p.source = e.currency == "USD" ? "1103" : "1102"
        p.cover(due: e.balance, net: e.netLeft, tax: e.taxLeft, choices.withholdings)
        _payment = State(initialValue: p)
    }

    var body: some View {
        FormSheet(title: "Registrar pago", ready: payment.ready, save: save) {
            PaymentFields(
                choices: choices, payment: $payment, person: expense.withholds, currency: expense.currency,
                due: expense.balance, net: expense.netLeft, tax: expense.taxLeft
            )
        }
    }

    private func save() async throws {
        let _: Saved = try await session.post(
            "api/movil/finanzas/gastos/\(expense.id)", ["action": "pagar", "payment": payment.body(usd: expense.currency == "USD")]
        )
    }
}

struct ExpenseForm: View {
    let choices: FinanceChoices
    let saved: (String) -> Void
    @Environment(Session.self) private var session
    @State private var supplier = ""
    @State private var description = ""
    @State private var account = ""
    @State private var type = "09"
    @State private var ncf = ""
    @State private var date = Date.now
    @State private var currency = "DOP"
    @State private var rate = ""
    @State private var services = ""
    @State private var goods = ""
    @State private var tax = ""
    @State private var creditable = true
    @State private var tip = ""
    @State private var selective = ""
    @State private var other = ""
    @State private var days = 0
    @State private var paid = false
    @State private var payment = PaymentDraft()

    var body: some View {
        FormSheet(title: "Registrar gasto", ready: ready, save: save) {
            Section {
                OptionPicker(label: "Suplidor", none: "Elige", options: choices.suppliers.map { Option(id: $0.id, name: $0.name) }, selection: $supplier)
                    .onChange(of: supplier) { pickSupplier() }
                TextField("Qué se compró", text: $description)
                OptionPicker(label: "Cuenta", none: "Elige", options: choices.accounts, selection: $account)
                Picker("Tipo para la DGII", selection: $type) { ForEach(choices.expenseTypes) { Text($0.name).tag($0.id) } }
            } footer: {
                if choices.suppliers.isEmpty { Text("Primero agrega el suplidor, en Finanzas, Suplidores.") }
            }
            Section {
                TextField("Comprobante (NCF)", text: $ncf).textInputAutocapitalization(.characters).autocorrectionDisabled()
                DatePicker("Fecha de la factura", selection: $date, in: ...Date.now, displayedComponents: .date)
            } footer: {
                Text("Déjalo vacío si no dieron uno con crédito fiscal.")
            }
            Section("Montos") {
                CurrencyPicker(currency: $currency).onChange(of: currency) { payment.source = currency == "USD" ? "1103" : "1102" }
                if currency == "USD" { AmountField(label: "Tasa del dólar", text: $rate).onChange(of: rate) { payment.rate = rate } }
                AmountField(label: "Servicios, sin ITBIS", text: $services)
                AmountField(label: "Artículos, sin ITBIS", text: $goods)
                AmountField(label: "ITBIS", text: $tax)
                if net > 0, tax.isEmpty { Button("Poner el 18%: \(Money.text(cents(net * 0.18), currency))") { tax = Money.plain(cents(net * 0.18)) } }
                if canCredit { Toggle("Descontar este ITBIS del que cobramos", isOn: $creditable) }
                DisclosureGroup("Propina y otros impuestos") {
                    AmountField(label: "Propina legal", text: $tip)
                    AmountField(label: "Impuesto selectivo", text: $selective)
                    AmountField(label: "Otros impuestos", text: $other)
                }
                LabeledContent("Total") { Text(Money.text(total, currency)).bold().monospacedDigit().foregroundStyle(.primary) }
            }
            Section {
                Toggle("Ya se pagó", isOn: $paid)
                if !paid { Stepper("Días para pagarlo: \(days)", value: $days, in: 0...365, step: 5) }
            }
            if paid {
                PaymentFields(choices: choices, payment: $payment, person: person, currency: currency, due: total, net: net, tax: amount(tax))
            }
        }
        // El pago siempre cubre el gasto completo, con su retención.
        .onChange(of: [total, net, amount(tax)]) { cover() }
    }

    private func cents(_ n: Double) -> Double { (n * 100).rounded() / 100 }
    private func amount(_ text: String) -> Double { Money.parse(text) ?? 0 }
    private var net: Double { cents(amount(services) + amount(goods)) }
    private var total: Double { cents(net + amount(tax) + amount(tip) + amount(selective) + amount(other)) }
    private var person: Bool { choices.suppliers.first { $0.id == supplier }?.kind == "persona" }
    // Solo estos comprobantes dejan descontar el ITBIS.
    private var canCredit: Bool { amount(tax) > 0 && ncf.trimmed.uppercased().range(of: "^(E(31|33|41|45)|B(01|03|11|15))", options: .regularExpression) != nil }
    private var ready: Bool {
        !supplier.isEmpty && !account.isEmpty && !description.trimmed.isEmpty && net > 0 && (!paid || payment.ready)
            && [services, goods, tax, tip, selective, other].allSatisfy { Money.parse($0) != nil }
    }

    private func cover() { payment.cover(due: total, net: net, tax: amount(tax), choices.withholdings) }
    private func pickSupplier() {
        guard let s = choices.suppliers.first(where: { $0.id == supplier }) else { return }
        days = s.creditDays
        if let usual = s.accountId, choices.accounts.contains(where: { $0.id == usual }) { account = usual }
        payment.withholding = s.kind == "persona" ? "" : "no"
        cover()
    }

    private func save() async throws {
        let draft: [String: Any] = [
            "supplier_id": supplier, "description": description.trimmed, "ncf": ncf.trimmed, "dgii_type": type, "ledger_account_id": account,
            "issue_date": Day.text(date), "credit_days": days, "currency": currency, "exchange_rate": currency == "USD" ? rate : "",
            "services_amount": services, "goods_amount": goods, "tax_amount": tax, "tax_creditable": canCredit && creditable,
            "selective_tax": selective, "other_taxes": other, "tip": tip,
        ]
        let reply: Saved = try await session.post(
            "api/movil/finanzas/gastos", ["draft": draft, "payment": paid ? payment.body(usd: currency == "USD") : NSNull()]
        )
        if let new = reply.id { saved(new) }
    }
}
