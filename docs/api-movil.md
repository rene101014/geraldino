# API de la app móvil

La app inicia sesión directo con Supabase Auth (correo y clave, llave pública) y
manda `Authorization: Bearer <access_token>` en cada petición. La app renueva
el token sola (`ios/Geraldino/Session.swift`). Para "olvidé mi clave", la app abre `/admin/login`.

| Ruta | Qué hace |
|---|---|
| `GET /api/movil/yo` | Persona, rol y opciones para crear (cuentas, editores) |
| `GET /api/movil/panel?to=/admin/…` | Solo admin: abre el panel web dentro de la app, con sesión propia |
| `GET /api/movil/trabajos` | `{ jobs: [...] }`, solo los suyos |
| `POST /api/movil/trabajos` | Camarógrafo: crea grabación. Cliente: solicita agenda |
| `GET /api/movil/trabajos/:id` | Detalle, con `actions` y `upload` permitidos ahora |
| `POST /api/movil/trabajos/:id/acciones` | `{ action, ... }` |
| `POST /api/oficina/:id/upload` | `{ kind, name, type, size }` → `{ url }` de Google |
| `POST /api/oficina/:id/files` | `{ kind, fileId }` registra el archivo ya subido |

## Acciones y sus campos

- `confirmar`: `shoot_date`, `shoot_time?`, `camera_id` (solo admin)
- `material_listo`: `target` (`"cliente"`, id de editor o `""`), `note?`
- `finales_listos`: `note?`
- `pedir_cambios`: `note`
- `enviar_a_mi_editor`: `client_editor_id`
- `quitar_archivo`: `file_id`
- `aprobar`, `deshacer_envio`, `cancelar`: sin campos

## Respuestas

- Bien: `{ ok, message, warning, jobId }`. Con `warning` la acción **sí** se hizo
  (por ejemplo, Google no dejó compartir una carpeta): mostrarla y no repetir.
- Mal: `{ error }` en español, listo para mostrar. 400 datos inválidos, 401 sesión
  vencida, 403 sin permiso, 404 no es suyo, 422 no se pudo.

La app muestra los botones según `actions` y `upload`; no debe repetir las reglas
de roles. Tras cada acción, volver a pedir el detalle.

Para subir, usar la `url` con PUT reanudable (`Content-Range`), igual que
`components/oficina/uploader.tsx`: tras un corte, preguntar con `bytes */total`.

## La app (`ios/`)

Swift nativo, sin librerías. Abrir `ios/Geraldino.xcodeproj`. Las pruebas de
`GeraldinoUITests` se saltan si no se les pasa un servidor de prueba
(`TEST_RUNNER_PRUEBA_API`, `TEST_RUNNER_PRUEBA_SUPABASE`); nunca usan producción.
