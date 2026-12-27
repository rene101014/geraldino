import PhotosUI
import SwiftUI
import WebKit

struct Mail: Decodable, Identifiable {
    let id: String
    let title: String
    let brandName: String
    let subject: String?
    let status: String
    let statusLabel: String
    let at: String
}

struct MailDetail: Decodable {
    struct Message: Decodable {
        let role: String
        let text: String
        let images: [String]
    }

    let id: String
    let title: String
    let brandName: String
    let subject: String?
    let previewText: String?
    let html: String?
    let status: String
    let statusLabel: String
    let at: String
    let messages: [Message]
    let listId: Int?
    let testEmail: String?

    var editable: Bool { status == "borrador" }
}

private struct MailList: Decodable {
    let brands: [Option]
    let mails: [Mail]
}

struct MailsView: View {
    let me: Me
    @Environment(Session.self) private var session
    @State private var path: [Route] = []
    @State private var runner = Runner()

    var body: some View {
        NavigationStack(path: $path) {
            Remote<MailList, _>(path: "api/movil/mailing", version: runner.version) { list in
                Section {
                    if list.brands.isEmpty { Text("Crea primero una marca en la web, en Mailing.").foregroundStyle(.secondary) }
                    ForEach(list.brands) { brand in
                        Button("Nuevo correo de \(brand.name)", systemImage: "square.and.pencil") { create(brand.id) }
                    }
                }
                .disabled(runner.busy)
                section("Borradores", list.mails.filter { $0.status == "borrador" })
                section("Programados", list.mails.filter { $0.status == "programada" })
                section("Enviados", list.mails.filter { $0.status == "enviada" })
            }
            .navigationTitle("Mailing")
            .modifier(RouteDestinations(me: me))
            .notices(runner)
        }
    }

    @ViewBuilder private func section(_ title: String, _ mails: [Mail]) -> some View {
        if !mails.isEmpty {
            Section(title) {
                ForEach(mails) { mail in
                    NavigationLink(value: Route.mail(mail.id)) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(mail.title).font(.headline).lineLimit(2)
                            if let subject = mail.subject { Text(subject).font(.subheadline).foregroundStyle(.secondary).lineLimit(1) }
                            Text("\(mail.brandName), \(Day.moment(mail.at))").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
    }

    private func create(_ brand: String) {
        runner.run {
            let reply: Saved = try await session.post("api/movil/mailing", ["brand_id": brand])
            if let id = reply.id { path.append(.mail(id)) }
        }
    }
}

struct MailView: View {
    let id: String
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var mail: MailDetail?
    @State private var error: String?
    @State private var runner = Runner()
    @State private var tab = Tab.chat
    @State private var text = ""
    @State private var images: [String] = []
    @State private var picked: [PhotosPickerItem] = []
    @State private var uploading = false
    @State private var asked: MailDetail.Message?
    @State private var started = Date.now
    @State private var sending = false
    @State private var deleting = false
    @FocusState private var typing: Bool

    private enum Tab { case chat, preview, results }

    private static let examples = [
        "Oferta de mesas para la fiesta del 31: 10% de descuento, válido hasta el 28. El botón va a WhatsApp.",
        "Recordatorio de que la fiesta es mañana, quedan pocas boletas.",
        "Anuncio de la próxima fiesta con el flyer que te subo.",
    ]

    var body: some View {
        VStack(spacing: 0) {
            if let mail {
                Picker("Vista", selection: $tab) {
                    Text("Conversación").tag(Tab.chat)
                    Text("Correo").tag(Tab.preview)
                    if !mail.editable { Text("Resultados").tag(Tab.results) }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)
                .padding(.bottom, 8)
                switch tab {
                case .chat: chat(mail)
                case .preview: preview(mail)
                case .results: MailResults(id: id, scheduled: mail.status == "programada" ? mail.at : nil)
                }
            } else if let error {
                ContentUnavailableView("No se pudo abrir", systemImage: "exclamationmark.triangle", description: Text(error))
            } else {
                Spacer(); ProgressView(); Spacer()
            }
        }
        .frame(maxWidth: .infinity)
        .navigationTitle(mail?.title ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        // Salir a mitad de la redacción la pierde.
        .navigationBarBackButtonHidden(asked != nil)
        .toolbar {
            if let mail {
                ToolbarItemGroup(placement: .primaryAction) {
                    if mail.editable, mail.html != nil {
                        Button("Enviar correo", systemImage: "paperplane") { sending = true }.disabled(asked != nil)
                    }
                    Menu("Más", systemImage: "ellipsis") {
                        Button("Eliminar correo", systemImage: "trash", role: .destructive) { deleting = true }
                    }
                    .disabled(asked != nil)
                }
            }
        }
        .sheet(isPresented: $sending) {
            if let mail { SendMailView(mail: mail) { Task { await load(); tab = .results } } }
        }
        .confirmationDialog("¿Eliminar este correo?", isPresented: $deleting, titleVisibility: .visible) {
            Button("Eliminar", role: .destructive) {
                runner.run {
                    let _: Saved = try await session.post("api/movil/mailing/\(id)", ["action": "borrar"])
                    dismiss()
                }
            }
        } message: {
            Text(mail?.status == "programada"
                ? "Se borra de aquí, pero Brevo lo enviará igual. Para pararlo, cancélalo en Brevo."
                : "Se borra con su conversación. Lo que ya está en Brevo no se toca.")
        }
        .notices(runner)
        .task { await load() }
    }

    private func chat(_ mail: MailDetail) -> some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    if mail.messages.isEmpty, asked == nil {
                        Text("Cuéntame qué correo quieres: el evento u oferta, precios, fechas y a dónde lleva el botón. Si tienes el flyer, súbelo.")
                            .foregroundStyle(.secondary)
                        ForEach(Self.examples, id: \.self) { example in
                            Button { text = example } label: {
                                Text(example).multilineTextAlignment(.leading).padding(12)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(.fill.tertiary, in: .rect(cornerRadius: 12))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    ForEach(Array(mail.messages.enumerated()), id: \.offset) { Bubble(message: $0.element) }
                    if let asked {
                        Bubble(message: asked)
                        HStack {
                            ProgressView()
                            Text("Diseñando el correo…")
                            Text(started, style: .timer).monospacedDigit()
                        }
                        .foregroundStyle(.secondary)
                        Text("Puede tardar un par de minutos. No salgas de la app.").font(.caption).foregroundStyle(.secondary)
                    }
                    Color.clear.frame(height: 1).id("fin")
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .defaultScrollAnchor(mail.messages.isEmpty ? .top : .bottom)
            .onChange(of: asked == nil) { withAnimation { proxy.scrollTo("fin", anchor: .bottom) } }
            .safeAreaInset(edge: .bottom) { if mail.editable { composer(mail) } }
        }
    }

    private func composer(_ mail: MailDetail) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if !images.isEmpty || uploading {
                HStack {
                    ForEach(images, id: \.self) { url in
                        Thumb(url: url).overlay(alignment: .topTrailing) {
                            Button("Quitar imagen", systemImage: "xmark.circle.fill") { images.removeAll { $0 == url } }
                                .labelStyle(.iconOnly).foregroundStyle(.white, .black).offset(x: 6, y: -6)
                        }
                    }
                    if uploading { ProgressView() }
                }
            }
            HStack(alignment: .bottom, spacing: 10) {
                PhotosPicker(selection: $picked, maxSelectionCount: 6, matching: .images) {
                    Label("Agregar imagen", systemImage: "photo.badge.plus").labelStyle(.iconOnly).font(.title2)
                }
                .disabled(uploading || images.count >= 6)
                .frame(minHeight: 40)
                TextField(mail.html == nil ? "¿Qué correo quieres?" : "Pide un cambio", text: $text, axis: .vertical)
                    .lineLimit(1...6)
                    .focused($typing)
                    .accessibilityLabel("Tu pedido")
                    .padding(.horizontal, 14).padding(.vertical, 10)
                    .background(.fill.tertiary, in: .rect(cornerRadius: 20))
                Button("Pedir", systemImage: "arrow.up.circle.fill", action: ask)
                    .labelStyle(.iconOnly).font(.title)
                    .disabled(text.trimmed.isEmpty || uploading)
                    .frame(minHeight: 40)
            }
        }
        .disabled(asked != nil)
        .padding(.horizontal).padding(.vertical, 10)
        .background(.bar)
        .onChange(of: picked) { _, items in upload(items) }
    }

    @ViewBuilder private func preview(_ mail: MailDetail) -> some View {
        if let html = mail.html {
            VStack(alignment: .leading, spacing: 2) {
                Text(mail.subject ?? "Sin asunto").font(.headline)
                if let text = mail.previewText { Text(text).font(.subheadline).foregroundStyle(.secondary).lineLimit(2) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal).padding(.bottom, 10)
            MailPreview(html: html).ignoresSafeArea(edges: .bottom)
        } else {
            ContentUnavailableView("Todavía no hay correo", systemImage: "envelope", description: Text("Pídelo en la conversación."))
        }
    }

    private func load() async {
        do {
            mail = try await session.get("api/movil/mailing/\(id)")
            error = nil
        } catch is CancellationError {
        } catch { self.error = error.localizedDescription }
    }

    private func upload(_ items: [PhotosPickerItem]) {
        guard !items.isEmpty else { return }
        picked = []
        uploading = true
        Task {
            for item in items.prefix(6 - images.count) {
                do {
                    guard let data = try await item.loadTransferable(type: Data.self), let jpeg = Self.jpeg(data) else {
                        throw AppError(message: "No se pudo leer la imagen.")
                    }
                    images.append(try await session.uploadMailImage(jpeg, mail: id))
                } catch { runner.notice = error.localizedDescription }
            }
            uploading = false
        }
    }

    // Tamaño razonable para un correo, y sin el formato propio del iPhone.
    private static func jpeg(_ data: Data) -> Data? {
        guard let image = UIImage(data: data) else { return nil }
        let scale = min(1, 1600 / max(image.size.width, image.size.height))
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.85) { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }

    private func ask() {
        guard asked == nil, !text.trimmed.isEmpty else { return }
        let request = MailDetail.Message(role: "user", text: text.trimmed, images: images)
        asked = request
        started = .now
        text = ""
        images = []
        typing = false
        Task {
            UIApplication.shared.isIdleTimerDisabled = true
            do {
                try await session.writeMail(id, text: request.text, images: request.images)
                await load()
                tab = .preview
            } catch {
                // Se devuelve el pedido al cuadro para no escribirlo otra vez.
                text = request.text
                images = request.images
                runner.notice = error.localizedDescription
                await load()
            }
            asked = nil
            UIApplication.shared.isIdleTimerDisabled = false
        }
    }
}

private struct Thumb: View {
    let url: String

    var body: some View {
        AsyncImage(url: URL(string: url)) { $0.resizable().scaledToFill() } placeholder: { Rectangle().fill(.fill.tertiary) }
            .frame(width: 60, height: 60)
            .clipShape(.rect(cornerRadius: 8))
    }
}

private struct Bubble: View {
    let message: MailDetail.Message
    private var mine: Bool { message.role == "user" }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(message.text).textSelection(.enabled)
            if !message.images.isEmpty { HStack { ForEach(message.images, id: \.self) { Thumb(url: $0) } } }
        }
        .padding(12)
        .background(mine ? AnyShapeStyle(.tint.opacity(0.25)) : AnyShapeStyle(.fill.tertiary), in: .rect(cornerRadius: 16))
        .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading)
        .padding(mine ? .leading : .trailing, 40)
    }
}

// Un correo es HTML: este es el único sitio donde la app lo dibuja. Sin
// JavaScript, y los enlaces se abren fuera.
private struct MailPreview: UIViewRepresentable {
    let html: String

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        guard context.coordinator.shown != html else { return }
        context.coordinator.shown = html
        view.loadHTMLString(html, baseURL: nil)
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        var shown: String?

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard action.navigationType == .linkActivated else { return .allow }
            if let url = action.request.url, ["http", "https", "mailto", "tel"].contains(url.scheme?.lowercased()) {
                await UIApplication.shared.open(url)
            }
            return .cancel
        }
    }
}

private struct SendMailView: View {
    struct Contacts: Decodable, Identifiable {
        let id: Int
        let name: String
        let contacts: Int
    }

    private struct Lists: Decodable { let lists: [Contacts] }
    private enum Step { case now, later }

    let mail: MailDetail
    let sent: () -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var lists: [Contacts]?
    @State private var error: String?
    @State private var list: Int
    @State private var test: String
    @State private var date = Date.now.addingTimeInterval(3600)
    @State private var confirming: Step?
    @State private var runner = Runner()

    init(mail: MailDetail, sent: @escaping () -> Void) {
        self.mail = mail
        self.sent = sent
        _list = State(initialValue: mail.listId ?? 0)
        _test = State(initialValue: mail.testEmail ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Quién lo recibe") {
                    if let lists {
                        Picker("Lista", selection: $list) {
                            Text("Elige").tag(0)
                            ForEach(lists) { Text("\($0.name) (\($0.contacts))").tag($0.id) }
                        }
                    } else if let error {
                        Text(error).foregroundStyle(.red)
                    } else {
                        ProgressView()
                    }
                }
                Section {
                    TextField("Correo", text: $test).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                    Button("Mandar prueba", systemImage: "envelope.badge") {
                        runner.run {
                            try await post(["action": "prueba", "emails": test.split { ", ".contains($0) }.map(String.init)])
                            runner.notice = "Prueba enviada a \(test). Revisa tu correo."
                        }
                    }
                    .disabled(chosen == nil || test.trimmed.isEmpty)
                } header: { Text("Prueba solo para ti") }
                Section("Enviar a la lista") {
                    Button("Enviar ahora", systemImage: "paperplane") { confirming = .now }.disabled(chosen == nil)
                    DatePicker("Fecha", selection: $date, in: Date.now.addingTimeInterval(180)...)
                    Button("Programar", systemImage: "clock") { confirming = .later }.disabled(chosen == nil)
                }
            }
            .disabled(runner.busy)
            .overlay { if runner.busy { ProgressView().controlSize(.large) } }
            .navigationTitle("Enviar correo")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() }.disabled(runner.busy) } }
            .confirmationDialog(
                "¿Enviar a \(chosen?.contacts ?? 0) contactos?",
                isPresented: .init(get: { confirming != nil }, set: { if !$0 { confirming = nil } }),
                titleVisibility: .visible, presenting: confirming
            ) { step in
                Button(step == .now ? "Sí, enviar ahora" : "Sí, programar") { send(step) }
            } message: { step in
                Text("“\(mail.subject ?? "")” le llega a la lista \(chosen?.name ?? "") \(step == .now ? "de inmediato" : "el " + when). Después no se puede cambiar.")
            }
            .notices(runner)
        }
        .interactiveDismissDisabled(runner.busy)
        .task {
            do {
                let reply: Lists = try await session.get("api/movil/mailing/\(mail.id)/listas")
                lists = reply.lists
                if chosen == nil { list = 0 }
            } catch { self.error = error.localizedDescription }
        }
    }

    // Solo cuenta si la lista sigue existiendo en Brevo.
    private var chosen: Contacts? { lists?.first { $0.id == list } }
    private var when: String { date.formatted(.dateTime.weekday(.wide).day().month(.wide).hour().minute().locale(Locale(identifier: "es_DO"))) }

    private func post(_ fields: [String: Any]) async throws {
        let _: Saved = try await session.post("api/movil/mailing/\(mail.id)", fields.merging(["list_id": list]) { a, _ in a })
    }

    private func send(_ step: Step) {
        runner.run {
            try await post(step == .now ? ["action": "enviar"] : ["action": "programar", "date": date.ISO8601Format()])
            dismiss()
            sent()
        }
    }
}

private struct MailResults: View {
    struct Stats: Decodable {
        let sent: Int
        let delivered: Int
        let opened: Int
        let clicked: Int
        let unsubscribed: Int
    }

    let id: String
    let scheduled: String?

    var body: some View {
        Remote<Stats, _>(path: "api/movil/mailing/\(id)/resultados") { s in
            if let scheduled, s.sent == 0 {
                Text("Sale el \(Day.moment(scheduled)). Los números aparecen después.").foregroundStyle(.secondary)
            }
            LabeledContent("Enviados", value: "\(s.sent)")
            LabeledContent("Entregados", value: "\(s.delivered)")
            LabeledContent("Lo abrieron", value: share(s.opened, s.delivered))
            LabeledContent("Tocaron un enlace", value: share(s.clicked, s.delivered))
            LabeledContent("Se dieron de baja", value: "\(s.unsubscribed)")
        }
    }

    private func share(_ n: Int, _ of: Int) -> String {
        of > 0 ? "\(n) (\((Double(n) / Double(of)).formatted(.percent.precision(.fractionLength(0...1)))))" : "\(n)"
    }
}
