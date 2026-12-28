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

    private func section(_ name: String, as user: String = "admin") {
        open(as: user)
        XCTAssert(app.tabBars.buttons[name].waitForExistence(timeout: 20))
        sleep(1) // el aviso de guardar clave termina de cerrarse
        app.tabBars.buttons[name].tap()
    }

    private func write(_ field: String, _ text: String, line: UInt = #line) {
        let match = NSPredicate(format: "placeholderValue == %@ OR label == %@", field, field)
        let input = app.descendants(matching: .any).matching(NSPredicate(format: "elementType IN {49, 52}")).matching(match).firstMatch
        for _ in 0..<4 where !(input.exists && input.isHittable) { app.swipeUp() }
        XCTAssert(input.waitForExistence(timeout: 5), "No hay campo: \(field)", line: line)
        input.tap()
        input.typeText(text)
    }

    func testCRM() {
        section("CRM")
        see("Marca EAB")
        shot("20-crm")
        app.navigationBars.buttons["Nuevo cliente"].tap()
        XCTAssert(app.textFields["Nombre"].waitForExistence(timeout: 15))
        write("Nombre", "Hotel Prueba")
        write("WhatsApp", "8095550000")
        app.navigationBars.buttons["Guardar"].tap()
        see("WhatsApp 8095550000")
        tap("Nuevo trabajo")
        XCTAssert(app.textFields["Título"].waitForExistence(timeout: 15))
        write("Título", "Video institucional")
        write("Monto", "45000")
        app.navigationBars.buttons["Guardar"].tap()
        see("RD$45,000.00")
        shot("21-cliente")
    }

    func testCotizaciones() {
        section("Finanzas")
        tap("Cotizaciones")
        see("Paquete anual")
        shot("22-cotizaciones")
        app.navigationBars.buttons["Nueva cotización"].tap()
        XCTAssert(app.textFields["Título"].waitForExistence(timeout: 15))
        write("Título", "Sesión de producto")
        write("Nombre en la cotización", "Ana")
        write("Descripción", "Fotos de catálogo")
        write("0", "10000")
        shot("23-cotizacion-formulario")
        app.navigationBars.buttons["Guardar"].tap()
        see("RD$11,800.00")
        see("Compartir enlace")
        shot("24-cotizacion")
        tap("Eliminar cotización")
        app.buttons["Eliminar"].firstMatch.tap()
        see("Paquete anual")
    }

    func testGalerias() {
        section("Galerías")
        see("Boda de Alejandra")
        sleep(2)
        shot("25-galerias")
        tap("Boda de Alejandra")
        see("Alejandra, 2 fotos")
        sleep(2)
        shot("26-galeria")
        tap("DSC_001.jpg")
        see("1 de 2")
        sleep(2)
        shot("27-foto")
        app.swipeLeft()
        see("2 de 2")
        app.navigationBars.buttons["Cerrar"].tap()
        tap("Traer fotos de Drive")
        see("8 fotos traídas")
        dismissKeyboardAndAlert()
        app.swipeDown()
        see("Alejandra, 2 fotos")
    }

    func testMailing() {
        section("Mailing")
        tap("Nuevo correo de Provenza")
        see("Cuéntame qué correo quieres")
        shot("28-correo-nuevo")
        write("Tu pedido", "FALLA")
        app.buttons["Pedir"].tap()
        see("fallo simulado", 40)
        dismissKeyboardAndAlert()
        // El pedido vuelve al cuadro para no escribirlo otra vez.
        let back = app.descendants(matching: .any).matching(NSPredicate(format: "value == 'FALLA'")).firstMatch
        XCTAssert(back.waitForExistence(timeout: 10))
        tap("Oferta de mesas") // un ejemplo reemplaza lo escrito
        app.buttons["Pedir"].tap()
        see("Diseñando el correo")
        shot("29-correo-pidiendo")
        see("DESPIDE EL AÑO", 60)
        shot("30-correo-vista")
        app.navigationBars.buttons["Enviar correo"].tap()
        see("Clientes fiestas (1,240)")
        shot("31-correo-enviar")
        tap("Enviar ahora")
        see("¿Enviar a 1,240 contactos?")
        shot("32-correo-confirmar")
        tap("Sí, enviar ahora")
        see("480 (40", 30)
        shot("33-correo-resultados")
    }

    func testOficinaAdmin() {
        section("Oficina")
        app.navigationBars.buttons["Nueva grabación"].tap()
        XCTAssert(app.textFields["Título"].waitForExistence(timeout: 15))
        write("Título", "Rodaje del hotel")
        write("Nombre del cliente", "Hotel Azul")
        write("Lugar", "Bávaro")
        shot("34-oficina-formulario")
        app.navigationBars.buttons["Guardar"].tap()
        see("Hotel Azul", 30)
        see("Cesar")
        shot("35-oficina-detalle")
        app.navigationBars.buttons["Editar"].tap()
        XCTAssert(app.textFields["Título"].waitForExistence(timeout: 15))
        write("Título", " 2")
        app.navigationBars.buttons["Guardar"].tap()
        see("Cambios guardados.")
        dismissKeyboardAndAlert()
        app.navigationBars.buttons.firstMatch.tap()
        see("Cesar, EditorNuestro")
        shot("36-oficina-lista")
    }

    // Un camarógrafo no recibe las secciones del administrador.
    private func choose(_ picker: String, _ option: String, line: UInt = #line) {
        let button = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", picker)).firstMatch
        for _ in 0..<4 where !(button.exists && button.isHittable) { app.swipeUp() }
        XCTAssert(button.waitForExistence(timeout: 5), "No hay selector: \(picker)", line: line)
        button.tap()
        let item = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", option)).allElementsBoundByIndex.last { $0.isHittable }
            ?? app.buttons.matching(NSPredicate(format: "label CONTAINS %@", option)).firstMatch
        XCTAssert(item.waitForExistence(timeout: 5), "No hay opción: \(option)", line: line)
        item.tap()
    }

    private func save() { app.navigationBars.buttons["Guardar"].tap() }

    // Usa la base de prueba de finanzas: rene (admin) y fin (finanzas).
    func testFinanzas1Ventas() {
        section("Finanzas", as: "rene")
        see("Nadie debe nada.")
        shot("40-finanzas")
        tap("Facturas")
        see("Todavía no hay facturas.")
        app.navigationBars.buttons["Nueva factura"].tap()
        XCTAssert(app.navigationBars["Nueva factura"].waitForExistence(timeout: 15))
        choose("Cliente", "EAB Social")
        write("Descripción", "Video de boda")
        write("Precio", "10000")
        shot("41-factura-nueva")
        save()
        see("Emitir factura")
        see("11,800.00")
        tap("Emitir factura")
        app.buttons["Emitir"].firstMatch.tap()
        // Sin razón social el servidor no la deja salir como crédito fiscal.
        see("exige razón social")
        shot("42-factura-motivo")
        dismissKeyboardAndAlert()
        tap("Editar borrador")
        XCTAssert(app.navigationBars["Editar borrador"].waitForExistence(timeout: 15))
        choose("Comprobante", "Consumo")
        save()
        sleep(2)
        tap("Emitir factura")
        app.buttons["Emitir"].firstMatch.tap()
        see("FAC-000001")
        tap("Registrar cobro")
        XCTAssert(app.navigationBars["Registrar cobro"].waitForExistence(timeout: 15))
        save()
        see("Saldada")
        shot("43-factura-cobrada")
        for _ in 0..<3 where !app.buttons["Anular"].exists { app.swipeUp() }
        app.buttons["Anular"].firstMatch.tap()
        see("El monto vuelve a quedar pendiente.")
        app.buttons["Sí, anular"].firstMatch.tap()
        see("Anulado")
    }

    func testFinanzas2Compras() {
        open(as: "fin")
        see("Por cobrar")
        sleep(1)
        XCTAssertFalse(app.tabBars.firstMatch.exists)
        XCTAssertFalse(app.buttons["Cotizaciones"].exists)
        tap("Suplidores")
        see("Agrega aquí")
        app.navigationBars.buttons["Nuevo suplidor"].tap()
        XCTAssert(app.textFields["Nombre o razón social"].waitForExistence(timeout: 15))
        write("Nombre o razón social", "Cesar Camara")
        choose("Qué es", "Persona")
        write("RNC o cédula", "00111111111")
        choose("Cuenta de siempre", "5101")
        shot("44-suplidor")
        save()
        see("Cesar Camara")
        app.navigationBars.buttons.firstMatch.tap()
        tap("Gastos")
        see("Todavía no hay gastos.")
        app.navigationBars.buttons["Registrar gasto"].tap()
        XCTAssert(app.textFields["Qué se compró"].waitForExistence(timeout: 15))
        choose("Suplidor", "Cesar")
        write("Qué se compró", "Grabar boda")
        write("Comprobante (NCF)", "E310000000009")
        write("Servicios, sin ITBIS", "10000")
        tap("Poner el 18%")
        shot("45-gasto-nuevo")
        save()
        see("GAS-000001")
        tap("Registrar pago")
        XCTAssert(app.navigationBars["Registrar pago"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.navigationBars.buttons["Guardar"].isEnabled, "Deja pagar sin decidir la retención")
        choose("Retención", "Honorarios")
        XCTAssertEqual(app.textFields["ISR retenido"].value as? String, "1500")
        XCTAssertEqual(app.textFields["Monto pagado"].value as? String, "8500")
        shot("46-pago")
        save()
        see("Pagado")
        shot("47-gasto-pagado")
        app.navigationBars.buttons.firstMatch.tap()
        see("Grabar boda")
        app.navigationBars.buttons.firstMatch.tap()
        tap("Reporte 606")
        see("Falta el RNC")
        app.buttons["Mes siguiente"].tap()
        see("RD$1,500.00")
        shot("48-606")
    }

    func test8SinSecciones() {
        open(as: "cam")
        see("Tus grabaciones")
        XCTAssertFalse(app.tabBars.firstMatch.exists)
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
