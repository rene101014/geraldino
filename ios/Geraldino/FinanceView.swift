import SwiftUI

struct FinanceSummary: Decodable {
    struct Total: Decodable, Identifiable {
        let currency: String
        let total: Double
        let overdue: Double
        var id: String { currency }
    }

    let receivable: [Total]
    let payable: [Total]
}

struct FinancePayment: Decodable, Identifiable {
    let id: String
    let date: String
    let amount: Double
    let withheld: Double
    let reference: String?
    let voided: Bool
}

// Listas para los formularios de finanzas.
struct FinanceChoices: Decodable {
    struct Client: Decodable, Identifiable {
        let id: String
        let name: String
        let fiscal: Bool
        let creditDays: Int
    }

    struct Service: Decodable, Identifiable {
        let id: String
        let name: String
        let dop: Double?
        let usd: Double?
        let taxable: Bool
    }

    struct Price: Decodable {
        let account: String
        let service: String
        let dop: Double?
        let usd: Double?
    }

    struct Withholding: Decodable, Identifiable {
        let id: String
        let name: String
        let rate: Double
        let type: String
    }

    let clients: [Client]
    let services: [Service]
    let prices: [Price]
    let invoiceTypes: [Option]
    let deposits: [Option]
    let suppliers: [Supplier]
    let supplierKinds: [Option]
    let accounts: [Option]
    let expenseTypes: [Option]
    let sources: [Option]
    let withholdings: [Withholding]

    // El precio especial del cliente manda sobre el de la lista.
    func price(of service: String, for client: String, in currency: String) -> Double? {
        let special = prices.first { $0.service == service && $0.account == client }
        let normal = services.first { $0.id == service }
        return currency == "USD" ? special?.usd ?? normal?.usd : special?.dop ?? normal?.dop
    }
}

struct WithFinanceChoices<Content: View>: View {
    @ViewBuilder let content: (FinanceChoices) -> Content
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var choices: FinanceChoices?
    @State private var error: String?

    var body: some View {
        if let choices {
            content(choices)
        } else {
            NavigationStack {
                VStack {
                    if let error {
                        ContentUnavailableView("No se pudo cargar", systemImage: "wifi.slash", description: Text(error))
                    } else {
                        ProgressView()
                    }
                }
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } } }
            }
            .task {
                do { choices = try await session.get("api/movil/finanzas/opciones") } catch { self.error = error.localizedDescription }
            }
        }
    }
}

struct FinanceView: View {
    let me: Me

    var body: some View {
        NavigationStack {
            Remote<FinanceSummary, _>(path: "api/movil/finanzas") { summary in
                totals("Por cobrar", summary.receivable, empty: "Nadie debe nada.")
                totals("Por pagar", summary.payable, empty: "No debemos nada.")
                Section("Ventas") {
                    if me.isAdmin { NavigationLink(value: Route.quotes) { Label("Cotizaciones", systemImage: "doc.text") } }
                    NavigationLink(value: Route.invoices) { Label("Facturas", systemImage: "doc.plaintext") }
                }
                Section {
                    NavigationLink(value: Route.expenses) { Label("Gastos", systemImage: "cart") }
                    NavigationLink(value: Route.suppliers) { Label("Suplidores", systemImage: "shippingbox") }
                    NavigationLink(value: Route.report606) { Label("Reporte 606", systemImage: "building.columns") }
                } header: {
                    Text("Compras")
                } footer: {
                    Text("El diario, las cuentas contables, los precios y los datos de la empresa se manejan en la página web.")
                }
            }
            .navigationTitle("Finanzas")
            .modifier(RouteDestinations(me: me))
            .toolbar { ToolbarItem(placement: .topBarLeading) { AccountMenu(me: me) } }
        }
    }

    private func totals(_ title: String, _ list: [FinanceSummary.Total], empty: String) -> some View {
        Section(title) {
            if list.isEmpty { Text(empty).foregroundStyle(.secondary) }
            ForEach(list) { item in
                VStack(alignment: .leading, spacing: 4) {
                    Text(Money.text(item.total, item.currency)).font(.title2.bold()).monospacedDigit()
                    if item.overdue > 0 {
                        Text("Vencido: \(Money.text(item.overdue, item.currency))").font(.subheadline).foregroundStyle(.red).monospacedDigit()
                    }
                }
            }
        }
    }
}

// Cobros de una factura o pagos de un gasto. Uno anulado se queda, tachado.
struct PaymentRows: View {
    let payments: [FinancePayment]
    let currency: String
    let busy: Bool
    let void: (String) -> Void
    @State private var asking: FinancePayment?

    var body: some View {
        ForEach(payments) { p in
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text(Money.text(p.amount, currency)).monospacedDigit()
                    Text([Day.label(p.date), p.reference, p.withheld > 0 ? "retenido \(Money.text(p.withheld, currency))" : nil]
                        .compactMap { $0 }.joined(separator: ", "))
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                .strikethrough(p.voided)
                Spacer()
                if p.voided {
                    Text("Anulado").font(.subheadline).foregroundStyle(.secondary)
                } else {
                    Button("Anular", role: .destructive) { asking = p }.buttonStyle(.borderless).foregroundStyle(.red).disabled(busy)
                }
            }
        }
        .confirmationDialog(
            "¿Anular \(Money.text(asking?.amount ?? 0, currency))?",
            isPresented: .init(get: { asking != nil }, set: { if !$0 { asking = nil } }),
            titleVisibility: .visible,
            presenting: asking
        ) { p in
            Button("Sí, anular", role: .destructive) { void(p.id) }
        } message: { _ in Text("El monto vuelve a quedar pendiente.") }
    }
}

// MARK: - Suplidores

struct Supplier: Decodable, Identifiable {
    let id: String
    let name: String
    let kind: String
    let taxId: String?
    let phone: String?
    let email: String?
    let address: String?
    let bankInfo: String?
    let creditDays: Int
    let accountId: String?
    let active: Bool
}

private struct SupplierList: Decodable { let suppliers: [Supplier] }

struct SuppliersView: View {
    @State private var search = ""
    @State private var creating = false
    @State private var editing: Supplier?
    @State private var version = 0

    var body: some View {
        Remote<SupplierList, _>(path: "api/movil/finanzas/suplidores", version: version) { list in
            let found = list.suppliers.filter { $0.name.matches(search) || ($0.taxId ?? "").matches(search) }
            if found.isEmpty {
                Text(list.suppliers.isEmpty ? "Agrega aquí a quienes les compras o les pagas." : "Sin resultados.").foregroundStyle(.secondary)
            }
            ForEach(found) { s in
                Button { editing = s } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(s.name).foregroundStyle(.primary)
                        Text(s.active ? s.taxId ?? "Sin RNC ni cédula" : "Sin uso").font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                .tint(.primary)
            }
        }
        .searchable(text: $search, prompt: "Buscar suplidor")
        .navigationTitle("Suplidores")
        .toolbar { Button("Nuevo suplidor", systemImage: "plus") { creating = true } }
        .sheet(isPresented: $creating, onDismiss: { version += 1 }) {
            WithFinanceChoices { SupplierForm(choices: $0, supplier: nil) }
        }
        .sheet(item: $editing, onDismiss: { version += 1 }) { s in
            WithFinanceChoices { SupplierForm(choices: $0, supplier: s) }
        }
    }
}

struct SupplierForm: View {
    let choices: FinanceChoices
    let supplier: Supplier?
    @Environment(Session.self) private var session
    @State private var name: String
    @State private var kind: String
    @State private var taxId: String
    @State private var phone: String
    @State private var email: String
    @State private var address: String
    @State private var bank: String
    @State private var days: String
    @State private var account: String
    @State private var active: Bool

    init(choices: FinanceChoices, supplier s: Supplier?) {
        self.choices = choices
        supplier = s
        _name = State(initialValue: s?.name ?? "")
        _kind = State(initialValue: s?.kind ?? "")
        _taxId = State(initialValue: s?.taxId ?? "")
        _phone = State(initialValue: s?.phone ?? "")
        _email = State(initialValue: s?.email ?? "")
        _address = State(initialValue: s?.address ?? "")
        _bank = State(initialValue: s?.bankInfo ?? "")
        _days = State(initialValue: String(s?.creditDays ?? 0))
        _account = State(initialValue: s?.accountId ?? "")
        _active = State(initialValue: s?.active ?? true)
    }

    var body: some View {
        FormSheet(title: supplier == nil ? "Nuevo suplidor" : "Suplidor", ready: !name.trimmed.isEmpty && !kind.isEmpty, save: save) {
            Section {
                TextField("Nombre o razón social", text: $name)
                OptionPicker(label: "Qué es", none: "Elige", options: choices.supplierKinds, selection: $kind)
                TextField("RNC o cédula", text: $taxId).autocorrectionDisabled()
            } footer: {
                Text("El RNC o la cédula hace falta para usar sus comprobantes.")
            }
            Section("Contacto") {
                TextField("Teléfono", text: $phone).keyboardType(.phonePad)
                TextField("Correo", text: $email).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Dirección", text: $address)
            }
            Section("Para pagarle") {
                TextField("Banco y número de cuenta", text: $bank, axis: .vertical).lineLimit(1...4)
                LabeledContent("Días que nos da") { TextField("0", text: $days).keyboardType(.numberPad).multilineTextAlignment(.trailing) }
                OptionPicker(label: "Cuenta de siempre", none: "Ninguna", options: accounts, selection: $account)
            }
            if supplier != nil { Section { Toggle("En uso", isOn: $active) } }
        }
    }

    // Una cuenta que ya no se usa no viene en la lista, pero no se debe perder.
    private var accounts: [Option] {
        account.isEmpty || choices.accounts.contains { $0.id == account }
            ? choices.accounts : choices.accounts + [Option(id: account, name: "La que tenía")]
    }

    private func save() async throws {
        var body: [String: Any] = [
            "name": name.trimmed, "kind": kind, "tax_id": taxId, "phone": phone, "email": email.trimmed, "address": address,
            "bank_info": bank, "credit_days": days.isEmpty ? "0" : days, "ledger_account_id": account,
        ]
        if active { body["active"] = "on" }
        let _: Saved = try await session.post("api/movil/finanzas/suplidores" + (supplier.map { "/\($0.id)" } ?? ""), body)
    }
}

// MARK: - Reporte 606

private struct Report606: Decodable {
    struct Totals: Decodable {
        let billed: Double
        let creditable: Double
        let isr: Double
        let itbis: Double
    }

    struct Problem: Decodable {
        let expense: String
        let supplier: String
        let message: String
    }

    let rncOk: Bool
    let count: Int
    let repeated: Int
    let withoutNcf: Int
    let totals: Totals
    let problems: [Problem]
    let over: Bool
    let ready: Bool
    let fileName: String
    let content: String?
    let sentAt: String?
    let changed: Bool

    // El archivo, listo para compartir o guardar en el teléfono.
    var file: URL? {
        guard let content else { return nil }
        let url = FileManager.default.temporaryDirectory.appending(path: fileName)
        return (try? Data(content.utf8).write(to: url)) == nil ? nil : url
    }
}

struct Report606View: View {
    @Environment(Session.self) private var session
    @State private var month = Calendar.current.date(byAdding: .month, value: -1, to: .now) ?? .now
    @State private var runner = Runner()
    @State private var asking: String?

    private var key: String { String(Day.text(month).prefix(7)) }

    var body: some View {
        Remote<Report606, _>(path: "api/movil/finanzas/606/\(key)", version: runner.version) { r in
            Section {
                HStack {
                    Button("Mes anterior", systemImage: "chevron.left") { move(-1) }
                    Spacer()
                    Text(title).font(.headline)
                    Spacer()
                    Button("Mes siguiente", systemImage: "chevron.right") { move(1) }.disabled(!r.over)
                }
                .labelStyle(.iconOnly).buttonStyle(.borderless)
            } footer: {
                Text(r.over ? "Se envía a más tardar el día 15 del mes siguiente." : "Este mes no ha terminado: espera al cierre para enviarlo.")
            }
            if let sent = r.sentAt {
                Section {
                    Text("Enviado: \(Day.moment(sent))")
                    if r.changed {
                        Text("Después cambiaron gastos o pagos de ese mes. Hay que mandar el archivo corregido y anotarlo otra vez.").foregroundStyle(.red)
                    }
                }
            }
            if !r.rncOk { Section { Text("Falta el RNC de la empresa. Se pone en la página web, en Nuestra empresa.").foregroundStyle(.red) } }
            if !r.problems.isEmpty {
                Section("Por corregir antes de enviar") {
                    ForEach(Array(r.problems.enumerated()), id: \.offset) { _, p in
                        NavigationLink(value: Route.expense(p.expense)) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(p.supplier).font(.headline)
                                Text(p.message).font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            Section {
                LabeledContent("Comprobantes", value: String(r.count))
                LabeledContent("Comprado, sin impuestos", value: Money.text(r.totals.billed, "DOP"))
                LabeledContent("ITBIS que se descuenta", value: Money.text(r.totals.creditable, "DOP"))
                LabeledContent("ISR retenido", value: Money.text(r.totals.isr, "DOP"))
                LabeledContent("ITBIS retenido", value: Money.text(r.totals.itbis, "DOP"))
            } footer: {
                VStack(alignment: .leading) {
                    if r.repeated > 0 { Text("Incluye \(r.repeated) de meses anteriores, porque la retención se hizo en este.") }
                    if r.withoutNcf > 0 { Text("Gastos sin comprobante que quedan fuera: \(r.withoutNcf).") }
                }
            }
            .monospacedDigit()
            Section {
                if let file = r.file { ShareLink(item: file) { Label("Compartir archivo", systemImage: "square.and.arrow.up") } }
                if r.over, r.ready, r.sentAt == nil || r.changed { Button("Ya lo envié", systemImage: "checkmark") { asking = "enviado" } }
                if r.sentAt != nil, !r.changed { Button("No se ha enviado", systemImage: "arrow.uturn.backward") { asking = "no_enviado" } }
            } footer: {
                if r.count == 0 {
                    Text("Sin comprobantes no se manda archivo: en la Oficina Virtual se presenta en Declaraciones en Cero.")
                } else if r.ready {
                    Text("Pásalo primero por la Herramienta de Pre-validación de la DGII.")
                }
            }
            .disabled(runner.busy)
        }
        .id(key)
        .navigationTitle("Reporte 606")
        .navigationBarTitleDisplayMode(.inline)
        .confirmationDialog(
            asking == "enviado" ? "¿La DGII ya recibió este archivo?" : "¿Quitar la marca de enviado?",
            isPresented: .init(get: { asking != nil }, set: { if !$0 { asking = nil } }),
            titleVisibility: .visible,
            presenting: asking
        ) { action in
            Button(action == "enviado" ? "Sí, ya lo recibió" : "Sí, quitarla") {
                let path = "api/movil/finanzas/606/\(key)"
                runner.run { let _: Saved = try await session.post(path, ["action": action]) }
            }
        }
        .notices(runner)
    }

    private var title: String {
        let text = month.formatted(.dateTime.month(.wide).year().locale(Locale(identifier: "es_DO")))
        return text.prefix(1).uppercased() + text.dropFirst()
    }

    private func move(_ by: Int) { month = Calendar.current.date(byAdding: .month, value: by, to: month) ?? month }
}
