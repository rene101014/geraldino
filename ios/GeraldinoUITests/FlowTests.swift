import XCTest

// Recorrido completo contra el servidor de prueba (nunca contra producción).
final class FlowTests: XCTestCase {
    private var app: XCUIApplication!
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        guard env["PRUEBA_API"] != nil else { throw XCTSkip("Falta el servidor de prueba.") }
    }

    private func open(as user: String, password: String = "prueba123") {
        app = XCUIApplication()
        app.launchArguments = ["-reset"]
        app.launchEnvironment = ["GERALDINO_API": env["PRUEBA_API"]!, "GERALDINO_SUPABASE": env["PRUEBA_SUPABASE"]!]
        app.launch()
        let email = app.textFields["Correo"]
        XCTAssert(email.waitForExistence(timeout: 15))
        email.tap()
        email.typeText("\(user)@test.test")
        app.secureTextFields["Clave"].tap()
        app.secureTextFields["Clave"].typeText(password)
        app.buttons["Entrar"].tap()
        // iOS ofrece guardar la clave y ese aviso tapa la app.
        for owner in [app!, XCUIApplication(bundleIdentifier: "com.apple.springboard")] {
            let later = owner.buttons.matching(NSPredicate(format: "label IN {'Not Now', 'Ahora no'}")).firstMatch
            if later.waitForExistence(timeout: 5) {
                later.tap()
                break
            }
        }
    }

    private func shot(_ name: String) {
        guard let folder = env["PRUEBA_FOTOS"] else { return }
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/\(name).png"))
    }

    private func see(_ text: String, _ timeout: TimeInterval = 15, line: UInt = #line) {
        let match = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
        let found = match.waitForExistence(timeout: timeout)
        if !found { shot("fallo-linea-\(line)") }
        XCTAssert(found, "No aparece: \(text)", line: line)
    }

    private func tap(_ label: String, line: UInt = #line) {
        let button = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
        if !button.waitForExistence(timeout: 10) { app.swipeUp() }
        XCTAssert(button.waitForExistence(timeout: 5), "No hay botón: \(label)", line: line)
        button.tap()
    }

    private func dismissKeyboardAndAlert() {
        if app.alerts.buttons["Entendido"].waitForExistence(timeout: 15) { app.alerts.buttons["Entendido"].tap() }
    }

    func test1ClaveMala() {
        open(as: "edw", password: "otra")
        see("El correo o la clave no son correctos.")
        shot("1-clave-mala")
    }

    func test2ClienteSolicita() {
        open(as: "edw")
        see("Nada por ahora")
        shot("2-cliente-vacio")
        tap("Solicitar agenda")
        let title = app.textFields["Qué necesitas"]
        XCTAssert(title.waitForExistence(timeout: 10))
        title.tap()
        title.typeText("Reel de lanzamiento")
        app.textFields["Lugar"].tap()
        app.textFields["Lugar"].typeText("Naco")
        app.swipeUp()
        tap("Agregar fotos o videos")
        let photo = app.scrollViews.images.matching(NSPredicate(format: "label CONTAINS 'Photo' OR label CONTAINS 'foto' OR label CONTAINS 'Foto'")).firstMatch
        XCTAssert(photo.waitForExistence(timeout: 20), "No abre la galería")
        photo.tap()
        let add = app.buttons.matching(NSPredicate(format: "label IN {'Add', 'Agregar', 'Añadir', 'Done', 'OK'}")).firstMatch
        XCTAssert(add.waitForExistence(timeout: 5), "No hay botón de agregar")
        add.tap()
        see(".")
        sleep(2)
        shot("3-cliente-formulario")
        app.navigationBars.buttons["Enviar"].tap()
        see("Por confirmar", 40)
        shot("4-cliente-detalle")
    }

    func test3CamarografoConfirma() {
        open(as: "cam")
        see("Solicitudes por confirmar")
        shot("5-camarografo-lista")
        tap("Reel de lanzamiento")
        tap("Yo la grabo")
        XCTAssert(app.navigationBars.buttons["Enviar"].waitForExistence(timeout: 10))
        shot("6-confirmar")
        app.navigationBars.buttons["Enviar"].tap()
        see("Confirmada.")
        dismissKeyboardAndAlert()
        see("Por grabar")
        // Sin archivos el servidor no lo acepta, y la app lo dice.
        tap("Material listo")
        XCTAssert(app.navigationBars.buttons["Enviar"].waitForExistence(timeout: 10))
        shot("7-material-listo")
        XCTAssertFalse(app.navigationBars.buttons["Enviar"].isEnabled, "Deja enviar sin elegir destino")
        tap("EditorNuestro")
        app.navigationBars.buttons["Enviar"].tap()
        see("está vacía")
    }

    // El material se sube desde la computadora entre esta prueba y la anterior.
    func test4CamarografoEnvia() {
        open(as: "cam")
        tap("Reel de lanzamiento")
        tap("Material listo")
        tap("EditorNuestro")
        app.navigationBars.buttons["Enviar"].tap()
        see("El aviso ya salió")
        dismissKeyboardAndAlert()
        see("En edición")
        shot("8-camarografo-enviado")
    }

    func test5AdminAprueba() {
        open(as: "admin")
        see("Por aprobar")
        shot("9-admin-lista")
        tap("Reel de lanzamiento")
        see("Revisa los finales")
        shot("10-admin-revisa")
        tap("Aprobar y entregar")
        tap("Entregar al cliente")
        see("Aprobado y entregado")
        dismissKeyboardAndAlert()
        see("Enviar por WhatsApp")
        shot("11-admin-entregado")
    }

    func test7Panel() {
        open(as: "admin")
        see("Reel de lanzamiento")
        sleep(1) // el aviso de guardar clave termina de cerrarse
        app.tabBars.buttons["Panel"].tap()
        see("Cotizaciones")
        shot("13-panel")
        tap("Galerías")
        let page = app.webViews.firstMatch
        XCTAssert(page.staticTexts["Entrega Provenza"].waitForExistence(timeout: 30), "El panel no abrió")
        shot("14-galerias")
        page.staticTexts["Entrega Provenza"].tap()
        XCTAssert(page.staticTexts["Selecciones del cliente"].waitForExistence(timeout: 15) || page.staticTexts["Fotos"].exists)
        shot("15-galeria")
        app.navigationBars.buttons["Página anterior"].tap()
        XCTAssert(page.staticTexts["Entrega Provenza"].waitForExistence(timeout: 15))
        // Volver y abrir otra sección: ya no hace falta otra sesión.
        app.navigationBars.buttons["Panel"].tap()
        tap("CRM")
        XCTAssert(page.staticTexts["EAB"].waitForExistence(timeout: 20))
        shot("16-crm")
    }

    // Un camarógrafo no recibe el panel, ni siquiera en el menú.
    func test8SinPanel() {
        open(as: "cam")
        see("Tus grabaciones")
        XCTAssertFalse(app.tabBars.buttons["Panel"].exists)
    }

    func test6ClienteRecibe() {
        open(as: "edw")
        see("Entregados")
        tap("Reel de lanzamiento")
        see("Ver y descargar")
        shot("12-cliente-entregado")
        // La sesión sobrevive al cerrar la app.
        app.terminate()
        app.launchArguments = []
        app.launch()
        see("Tus trabajos")
    }
}
