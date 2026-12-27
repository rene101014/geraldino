import SwiftUI
import UIKit
import WebKit

struct PanelItem: Decodable, Hashable {
    let path: String
    let label: String
    let symbol: String
}

// Menú del panel de administración. La lista viene del servidor: es la misma
// del menú de la web.
struct PanelView: View {
    let items: [PanelItem]

    var body: some View {
        NavigationStack {
            List(items, id: \.path) { item in
                NavigationLink(value: item) { Label(item.label, systemImage: item.symbol) }
            }
            .navigationTitle("Panel")
            .navigationDestination(for: PanelItem.self) { WebPage(item: $0) }
        }
    }
}

struct WebPage: View {
    let item: PanelItem
    @Environment(Session.self) private var session
    @State private var web = WebController()

    var body: some View {
        WebContainer(web: web)
            .ignoresSafeArea(.container, edges: .bottom)
            .overlay(alignment: .top) {
                if web.loading { ProgressView(value: web.progress).progressViewStyle(.linear) }
            }
            .overlay {
                if let error = web.error {
                    ContentUnavailableView {
                        Label("No se pudo abrir", systemImage: "wifi.slash")
                    } description: {
                        Text(error)
                    } actions: {
                        Button("Intentar de nuevo") { web.retry() }.buttonStyle(.borderedProminent)
                    }
                    .background(.background)
                }
            }
            .navigationTitle(item.label)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar(.hidden, for: .tabBar)
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    Button("Página anterior", systemImage: "chevron.backward.circle") { web.view.goBack() }
                        .disabled(!web.canGoBack)
                    Button("Recargar", systemImage: "arrow.clockwise") { web.retry() }
                }
            }
            .sheet(item: $web.download) { ShareSheet(url: $0.url) }
            .alert(web.notice ?? "", isPresented: .init(get: { web.notice != nil }, set: { if !$0 { web.notice = nil } })) {
                Button("Entendido") {}
            }
            .task { web.start(path: item.path, session: session) }
    }
}

struct DownloadedFile: Identifiable {
    let url: URL
    var id: URL { url }
}

// Navegador del panel. Solo muestra páginas de Geraldino; lo demás se abre fuera.
@MainActor @Observable
final class WebController: NSObject {
    private(set) var loading = false
    private(set) var progress = 0.0
    private(set) var canGoBack = false
    private(set) var error: String?
    var notice: String?
    var download: DownloadedFile?

    @ObservationIgnored let view: WKWebView
    @ObservationIgnored private var session: Session?
    @ObservationIgnored private var path = "/admin"
    @ObservationIgnored private var entering = false
    @ObservationIgnored private var observers: [NSKeyValueObservation] = []
    @ObservationIgnored private var destination: URL?

    override init() {
        let config = WKWebViewConfiguration()
        config.applicationNameForUserAgent = "GeraldinoApp" // APP_USER_AGENT en la web
        config.allowsInlineMediaPlayback = true
        view = WKWebView(frame: .zero, configuration: config)
        super.init()
        view.navigationDelegate = self
        view.uiDelegate = self
        #if DEBUG
        view.isInspectable = true
        #endif
        observers = [
            view.observe(\.estimatedProgress) { [weak self] view, _ in
                MainActor.assumeIsolated { self?.progress = view.estimatedProgress }
            },
            view.observe(\.isLoading) { [weak self] view, _ in
                MainActor.assumeIsolated { self?.loading = view.isLoading }
            },
            view.observe(\.canGoBack) { [weak self] view, _ in
                MainActor.assumeIsolated { self?.canGoBack = view.canGoBack }
            },
            // La web cambia de página sin recargar: si la sesión venció ahí,
            // solo se nota en la dirección.
            view.observe(\.url) { [weak self] view, _ in
                MainActor.assumeIsolated {
                    guard let self, view.url?.path() == "/admin/login", !view.isLoading else { return }
                    self.enter()
                }
            },
        ]
    }

    func start(path: String, session: Session) {
        guard self.session == nil else { return }
        self.session = session
        self.path = path
        view.load(URLRequest(url: Config.api.appending(path: path)))
    }

    func retry() {
        error = nil
        entering = false
        if let url = view.url, isOurs(url), url.path().hasPrefix("/admin") {
            view.load(URLRequest(url: url))
        } else {
            view.load(URLRequest(url: Config.api.appending(path: path)))
        }
    }

    // Pide al servidor una sesión para este navegador, con la de la app.
    private func enter() {
        guard !entering, let session else {
            if entering { error = "Tu sesión no se pudo abrir en el panel." }
            return
        }
        entering = true
        Task {
            do {
                let url = Config.api.appending(path: "api/movil/panel")
                    .appending(queryItems: [URLQueryItem(name: "to", value: path)])
                var request = URLRequest(url: url)
                request.setValue("Bearer \(try await session.accessToken())", forHTTPHeaderField: "Authorization")
                view.load(request)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func isOurs(_ url: URL) -> Bool {
        url.scheme == Config.api.scheme && url.host() == Config.api.host() && url.port == Config.api.port
    }

    private func fail(_ error: Error) {
        let code = (error as NSError).code
        // Cancelada (otra página la reemplazó) o convertida en descarga.
        guard code != NSURLErrorCancelled, code != 102 else { return }
        self.error = "Revisa tu internet e intenta de nuevo."
    }
}

extension WebController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        // Videos y otros contenidos incrustados.
        if let frame = action.targetFrame, !frame.isMainFrame { return .allow }
        guard isOurs(url) else {
            if ["http", "https", "mailto", "tel", "whatsapp"].contains(url.scheme?.lowercased()) {
                await UIApplication.shared.open(url)
                return .cancel
            }
            return url.scheme == "about" || url.scheme == "blob" ? .allow : .cancel
        }
        if action.shouldPerformDownload { return .download }
        switch url.path() {
        case "/admin/login":
            enter()
            return .cancel
        case "/api/google/oauth/start":
            // Google no permite dar permisos desde un navegador incrustado.
            notice = "Google Drive se conecta desde la computadora, en Galerías."
            return .cancel
        default:
            return .allow
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        let http = response.response as? HTTPURLResponse
        if response.isForMainFrame, http?.url?.path() == "/api/movil/panel" {
            error = "El panel no te dejó entrar. Sal de la cuenta y vuelve a entrar."
            return .cancel
        }
        let attachment = http?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") == true
        return attachment || !response.canShowMIMEType ? .download : .allow
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        entering = false
        error = nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fail(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { fail(error) }

    // iOS cierra el navegador si falta memoria; sin esto queda en blanco.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }
}

extension WebController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        destination = folder.appending(path: (suggestedFilename as NSString).lastPathComponent)
        return destination
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let destination { self.download = DownloadedFile(url: destination) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        notice = "No se pudo descargar. Intenta de nuevo."
    }
}

extension WebController: WKUIDelegate {
    // Enlaces que en la computadora abren otra pestaña.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for action: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = action.request.url, isOurs(url) { webView.load(action.request) }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        _ = await ask(message, cancel: false)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await ask(message, cancel: true)
    }

    private func ask(_ message: String, cancel: Bool) async -> Bool {
        guard var top = view.window?.rootViewController else { return false }
        while let next = top.presentedViewController { top = next }
        return await withCheckedContinuation { reply in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            if cancel { alert.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in reply.resume(returning: false) }) }
            alert.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in reply.resume(returning: true) })
            top.present(alert, animated: true)
        }
    }
}

private struct WebContainer: UIViewRepresentable {
    let web: WebController
    func makeUIView(context: Context) -> WKWebView { web.view }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

private struct ShareSheet: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [url], applicationActivities: nil)
    }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
