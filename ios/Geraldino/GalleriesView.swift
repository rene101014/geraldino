import Photos
import SwiftUI

struct Gallery: Decodable, Identifiable {
    let id: String
    let title: String
    let clientName: String?
    let typeLabel: String
    let status: String
    let statusLabel: String
    let cover: String?
}

struct GalleryDetail: Decodable, Identifiable {
    struct Photo: Decodable, Identifiable, Hashable {
        let id: String
        let fileId: String
        let name: String
    }

    struct Submission: Decodable, Identifiable {
        let id: String
        let clientName: String?
        let note: String?
        let at: String
        let files: [String]
    }

    let id: String
    let title: String
    let clientName: String?
    let clientEmail: String?
    let type: String
    let typeLabel: String
    let status: String
    let isPrivate: Bool
    let hasPassword: Bool
    let url: URL
    let deliveryFormat: String
    let selectionLimit: Int?
    let allowDownloads: Bool
    let folderId: String?
    let folderName: String?
    let syncedAt: String?
    let statuses: [Option]
    let photos: [Photo]
    let submissions: [Submission]
}

private struct GalleryList: Decodable { let galleries: [Gallery] }

// Fotos ya bajadas, para no pedirlas otra vez al deslizar. Se borran al salir.
@MainActor enum PhotoStore {
    private static let cache: NSCache<NSString, UIImage> = {
        let cache = NSCache<NSString, UIImage>()
        cache.totalCostLimit = 150 * 1024 * 1024
        return cache
    }()

    static func cached(_ id: String, _ size: Int) -> UIImage? { cache.object(forKey: "\(id)-\(size)" as NSString) }

    static func load(_ id: String, _ size: Int, _ session: Session) async throws -> UIImage {
        if let hit = cached(id, size) { return hit }
        let data = try await session.photo(id, size: size)
        guard let image = await UIImage(data: data)?.byPreparingForDisplay() else {
            throw AppError(message: "No se pudo leer la foto.")
        }
        let cost = Int(image.size.width * image.scale * image.size.height * image.scale * 4)
        cache.setObject(image, forKey: "\(id)-\(size)" as NSString, cost: cost)
        return image
    }

    static func clear() { cache.removeAllObjects() }
}

struct DrivePhoto: View {
    let fileId: String
    let size: Int
    var fill = true
    @Environment(Session.self) private var session
    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        ZStack {
            if fill { Rectangle().fill(.fill.tertiary) }
            if let image = image ?? PhotoStore.cached(fileId, size) {
                Image(uiImage: image).resizable().aspectRatio(contentMode: fill ? .fill : .fit)
            } else if failed {
                Image(systemName: "photo").foregroundStyle(.secondary)
            } else if !fill {
                ProgressView()
            }
        }
        .task(id: fileId) {
            do {
                image = try await PhotoStore.load(fileId, size, session)
            } catch is CancellationError {
            } catch { failed = true }
        }
    }
}

struct GalleriesView: View {
    let me: Me
    @State private var path: [Route] = []
    @State private var search = ""
    @State private var creating = false

    var body: some View {
        NavigationStack(path: $path) {
            Remote<GalleryList, _>(path: "api/movil/galerias") { list in
                let found = list.galleries.filter { $0.title.matches(search) || ($0.clientName ?? "").matches(search) }
                if found.isEmpty {
                    Text(list.galleries.isEmpty ? "Todavía no hay galerías." : "Sin resultados.").foregroundStyle(.secondary)
                }
                ForEach(found) { gallery in
                    NavigationLink(value: Route.gallery(gallery.id)) { row(gallery) }
                }
            }
            .searchable(text: $search, prompt: "Buscar galería")
            .navigationTitle("Galerías")
            .modifier(RouteDestinations(me: me))
            .toolbar { Button("Nueva galería", systemImage: "plus") { creating = true } }
            .sheet(isPresented: $creating) { GalleryForm(gallery: nil) { path = [.gallery($0)] } }
        }
    }

    private func row(_ gallery: Gallery) -> some View {
        HStack(spacing: 14) {
            Group {
                if let cover = gallery.cover { DrivePhoto(fileId: cover, size: 400) } else {
                    ZStack { Rectangle().fill(.fill.tertiary); Image(systemName: "photo").foregroundStyle(.secondary) }
                }
            }
            .frame(width: 72, height: 72)
            .clipShape(.rect(cornerRadius: 10))
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(gallery.title).font(.headline).lineLimit(2)
                if let client = gallery.clientName { Text(client).font(.subheadline).foregroundStyle(.secondary).lineLimit(1) }
                HStack {
                    StatusTag(label: gallery.statusLabel, status: gallery.status)
                    Text(gallery.typeLabel).font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }
}

struct GalleryView: View {
    let id: String
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var editing: GalleryDetail?
    @State private var viewing: Viewing?
    @State private var deleting = false
    @State private var syncing = false

    struct Viewing: Identifiable {
        let photos: [GalleryDetail.Photo]
        let start: String
        var id: String { start }
    }

    var body: some View {
        Remote<GalleryDetail, _>(path: "api/movil/galerias/\(id)", version: runner.version) { g in
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(g.title).font(.title2.bold())
                    if let client = g.clientName { Text(client).foregroundStyle(.secondary) }
                    Text(summary(g)).font(.subheadline).foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)
                Picker("Estado", selection: .init(get: { g.status }, set: { status in
                    runner.run { let _: Saved = try await session.post("api/movil/galerias/\(id)", ["action": "estado", "status": status]) }
                })) {
                    ForEach(g.statuses) { Text($0.name).tag($0.id) }
                }
                .disabled(runner.busy)
            }
            Section("Enviar al cliente") {
                ShareLink(item: g.url) { Label("Compartir enlace", systemImage: "square.and.arrow.up") }
                Link(destination: g.url) { Label("Ver como el cliente", systemImage: "eye") }
            }
            if g.type == "selection" {
                Section("Lo que eligió el cliente") {
                    if g.submissions.isEmpty { Text("Todavía no ha enviado su selección.").foregroundStyle(.secondary) }
                    ForEach(g.submissions) { submission($0, g) }
                }
            }
            Section {
                if g.photos.isEmpty {
                    Text("No hay fotos. Tráelas desde la carpeta de Drive.").foregroundStyle(.secondary)
                } else {
                    grid(g.photos)
                }
                Button {
                    syncing = true
                    runner.run {
                        defer { syncing = false }
                        let reply: Saved = try await session.post("api/movil/galerias/\(id)", ["action": "sincronizar"])
                        runner.notice = "\(reply.count ?? 0) fotos traídas de Drive."
                    }
                } label: {
                    HStack {
                        Label(syncing ? "Trayendo fotos…" : "Traer fotos de Drive", systemImage: "arrow.triangle.2.circlepath")
                        if syncing { Spacer(); ProgressView() }
                    }
                }
                .disabled(runner.busy)
            } header: {
                Text(g.photos.isEmpty ? "Fotos" : "\(g.photos.count) fotos")
            } footer: {
                if let at = g.syncedAt { Text("Última vez: \(Day.moment(at))") }
            }
            Section {
                Button("Editar galería", systemImage: "pencil") { editing = g }
                Button("Eliminar galería", systemImage: "trash", role: .destructive) { deleting = true }.foregroundStyle(.red)
            }
            .disabled(runner.busy)
        }
        .navigationTitle("Galería")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $editing, onDismiss: runner.reload) { GalleryForm(gallery: $0) { _ in } }
        .fullScreenCover(item: $viewing) { PhotoViewer(photos: $0.photos, start: $0.start) }
        .confirmationDialog("¿Eliminar esta galería?", isPresented: $deleting, titleVisibility: .visible) {
            Button("Eliminar", role: .destructive) {
                runner.run(reload: false) {
                    let _: Saved = try await session.post("api/movil/galerias/\(id)", ["action": "borrar"])
                    dismiss()
                }
            }
        } message: { Text("El cliente pierde el acceso y se borra lo que eligió. Las fotos siguen en tu Drive.") }
        .notices(runner)
    }

    private func summary(_ g: GalleryDetail) -> String {
        var parts = [g.typeLabel, g.isPrivate ? "Privada" : "Pública"]
        if let limit = g.selectionLimit { parts.append("hasta \(limit) fotos") }
        return parts.joined(separator: ", ")
    }

    private func grid(_ photos: [GalleryDetail.Photo]) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: 3)], spacing: 3) {
            ForEach(photos) { photo in
                Button { viewing = Viewing(photos: photos, start: photo.id) } label: {
                    Color.clear
                        .aspectRatio(1, contentMode: .fit)
                        .overlay { DrivePhoto(fileId: photo.fileId, size: 400) }
                        .clipped()
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(photo.name)
            }
        }
        .listRowInsets(EdgeInsets())
    }

    @ViewBuilder private func submission(_ s: GalleryDetail.Submission, _ g: GalleryDetail) -> some View {
        let names = Set(s.files)
        let chosen = g.photos.filter { names.contains($0.name) }
        VStack(alignment: .leading, spacing: 4) {
            Text("\(s.clientName ?? g.clientName ?? "Cliente"), \(s.files.count) fotos").font(.headline)
            Text(Day.moment(s.at)).font(.subheadline).foregroundStyle(.secondary)
            if let note = s.note { Text(note) }
        }
        if !chosen.isEmpty { grid(chosen) }
        ShareLink(item: s.files.joined(separator: "\n")) {
            Label("Compartir nombres para Lightroom", systemImage: "list.bullet")
        }
    }
}

struct PhotoViewer: View {
    let photos: [GalleryDetail.Photo]
    @State private var current: String
    @State private var runner = Runner()
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss

    init(photos: [GalleryDetail.Photo], start: String) {
        self.photos = photos
        _current = State(initialValue: start)
    }

    var body: some View {
        NavigationStack {
            TabView(selection: $current) {
                ForEach(photos) { photo in
                    Zoomable { DrivePhoto(fileId: photo.fileId, size: 1600, fill: false) }.tag(photo.id)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .background(.black)
            .ignoresSafeArea(edges: .bottom)
            .navigationTitle("\((photos.firstIndex { $0.id == current } ?? 0) + 1) de \(photos.count)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    Button("Guardar en Fotos", systemImage: "square.and.arrow.down", action: save).disabled(runner.busy)
                }
            }
            .notices(runner)
        }
    }

    private func save() {
        guard let photo = photos.first(where: { $0.id == current }) else { return }
        runner.run {
            let image = try await PhotoStore.load(photo.fileId, 1600, session)
            guard await PHPhotoLibrary.requestAuthorization(for: .addOnly) == .authorized else {
                throw AppError(message: "Activa el permiso de Fotos en Configuración para guardarla.")
            }
            try await PHPhotoLibrary.shared().performChanges { PHAssetChangeRequest.creationRequestForAsset(from: image) }
            runner.notice = "Guardada en Fotos, en tamaño para compartir. El original está en Drive."
        }
    }
}

// Acercar con dos dedos o doble toque.
private struct Zoomable<Content: View>: UIViewRepresentable {
    @ViewBuilder let content: Content

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> UIScrollView {
        let scroll = UIScrollView()
        scroll.delegate = context.coordinator
        scroll.maximumZoomScale = 4
        scroll.showsVerticalScrollIndicator = false
        scroll.showsHorizontalScrollIndicator = false
        scroll.contentInsetAdjustmentBehavior = .never
        let view = context.coordinator.host.view!
        view.backgroundColor = .clear
        view.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(view)
        NSLayoutConstraint.activate([
            view.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
            view.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
            view.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
            view.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
            view.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor),
            view.heightAnchor.constraint(equalTo: scroll.frameLayoutGuide.heightAnchor),
        ])
        let double = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.toggle))
        double.numberOfTapsRequired = 2
        scroll.addGestureRecognizer(double)
        return scroll
    }

    // UIHostingController no hereda el entorno: hay que pasarle la sesión.
    func updateUIView(_ scroll: UIScrollView, context: Context) {
        context.coordinator.host.rootView = AnyView(content.environment(context.environment[Session.self]))
    }

    final class Coordinator: NSObject, UIScrollViewDelegate {
        let host = UIHostingController(rootView: AnyView(EmptyView()))
        func viewForZooming(in scrollView: UIScrollView) -> UIView? { host.view }
        @objc func toggle(_ tap: UITapGestureRecognizer) {
            guard let scroll = tap.view as? UIScrollView else { return }
            if scroll.zoomScale > 1 { scroll.setZoomScale(1, animated: true) } else {
                let point = tap.location(in: host.view)
                scroll.zoom(to: CGRect(x: point.x - 60, y: point.y - 60, width: 120, height: 120), animated: true)
            }
        }
    }
}

struct GalleryForm: View {
    let gallery: GalleryDetail?
    let saved: (String) -> Void
    @Environment(Session.self) private var session
    @State private var title: String
    @State private var clientName: String
    @State private var clientEmail: String
    @State private var folder: String
    @State private var type: String
    @State private var format: String
    @State private var limit: String
    @State private var isPrivate: Bool
    @State private var password = ""
    @State private var downloads: Bool

    init(gallery g: GalleryDetail?, saved: @escaping (String) -> Void) {
        gallery = g
        self.saved = saved
        _title = State(initialValue: g?.title ?? "")
        _clientName = State(initialValue: g?.clientName ?? "")
        _clientEmail = State(initialValue: g?.clientEmail ?? "")
        _folder = State(initialValue: g?.folderId ?? "")
        _type = State(initialValue: g?.type ?? "selection")
        _format = State(initialValue: g?.deliveryFormat ?? "download")
        _limit = State(initialValue: g?.selectionLimit.map(String.init) ?? "")
        _isPrivate = State(initialValue: g?.isPrivate ?? true)
        _downloads = State(initialValue: g?.allowDownloads ?? false)
    }

    var body: some View {
        FormSheet(title: gallery == nil ? "Nueva galería" : "Editar galería", ready: ready, save: save) {
            Section {
                TextField("Título", text: $title)
                TextField("Cliente (opcional)", text: $clientName)
                TextField("Correo del cliente (opcional)", text: $clientEmail).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
            }
            Section {
                TextField("Enlace de la carpeta", text: $folder).textInputAutocapitalization(.never).autocorrectionDisabled()
                PasteButton(payloadType: String.self) { strings in if let text = strings.first { folder = text.trimmed } }
            } header: {
                Text("Carpeta de Google Drive")
            } footer: {
                if let name = gallery?.folderName { Text("Ahora usa: \(name)") }
            }
            Section {
                Picker("Para", selection: $type) {
                    Text("Que el cliente elija").tag("selection")
                    Text("Entregar el trabajo").tag("delivery")
                }
                if type == "selection" {
                    TextField("Máximo de fotos (opcional)", text: $limit).keyboardType(.numberPad)
                } else {
                    Picker("Formato", selection: $format) {
                        Text("Galería").tag("download")
                        Text("Álbum diseñado").tag("album")
                    }
                    Toggle("Permitir descargas", isOn: $downloads)
                }
            }
            Section {
                Toggle("Privada, con contraseña", isOn: $isPrivate)
                if isPrivate {
                    TextField(needsPassword ? "Contraseña para el cliente" : "Nueva contraseña (vacío: no cambia)", text: $password)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                }
            } footer: {
                if !isPrivate { Text("Cualquiera que tenga el enlace puede verla.") }
            }
        }
    }

    private var needsPassword: Bool { isPrivate && gallery?.hasPassword != true }

    private var ready: Bool {
        !title.trimmed.isEmpty && !folder.trimmed.isEmpty && (!needsPassword || !password.isEmpty)
            && (type != "selection" || limit.isEmpty || (Int(limit) ?? 0) > 0)
    }

    private func save() async throws {
        var body = [
            "action": "guardar", "title": title.trimmed, "client_name": clientName, "client_email": clientEmail.trimmed,
            "drive_folder": folder.trimmed, "type": type, "delivery_format": format, "selection_limit": limit,
            "visibility": isPrivate ? "private" : "public", "password": password,
        ]
        if type == "delivery", downloads { body["allow_downloads"] = "on" }
        let reply: Saved = try await session.post(gallery.map { "api/movil/galerias/\($0.id)" } ?? "api/movil/galerias", body)
        if let id = reply.id { saved(id) }
    }
}
