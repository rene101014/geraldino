import SwiftUI

@main
struct GeraldinoApp: App {
    @State private var session = Session()

    var body: some Scene {
        WindowGroup {
            // ZStack y no Group: en un Group, `.task` se repetiría con cada
            // cambio de estado y reiniciaría la sesión en bucle.
            ZStack {
                switch session.state {
                case .loading:
                    ProgressView()
                case .signedOut:
                    LoginView()
                case .offline(let message):
                    ContentUnavailableView {
                        Label("No se pudo entrar", systemImage: "wifi.slash")
                    } description: {
                        Text(message)
                    } actions: {
                        Button("Intentar de nuevo") { Task { await session.start() } }
                            .buttonStyle(.borderedProminent)
                        Button("Salir") { session.signOut() }
                    }
                case .signedIn(let me):
                    if let panel = me.panel, !panel.isEmpty {
                        TabView {
                            JobsView(me: me).tabItem { Label("Oficina", systemImage: "film.stack") }
                            PanelView(items: panel).tabItem { Label("Panel", systemImage: "square.grid.2x2") }
                        }
                    } else {
                        JobsView(me: me)
                    }
                }
            }
            .environment(session)
            .preferredColorScheme(.dark)
            .environment(\.locale, Locale(identifier: "es_DO"))
            .task { await session.start() }
        }
    }
}
