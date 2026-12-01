# Chill Monkey · Apliiq

## Preparar La Llave con la cuenta gratuita

[Descarga la ficha de producción](https://raw.githubusercontent.com/jesusEMJ16/apliiq-mcp-server/main/room-key.html) y ábrela en tu navegador. Puedes seleccionar el PNG en tu equipo, copiar la nota del bordado en inglés y abrir la camiseta AS Colour 5053 en Apliiq. La vista previa de la ficha funciona en tu dispositivo. La cuenta del proveedor guarda el diseño cuando pulsas **Save design** en su personalizador.

La propuesta lleva un bordado de 45 mm de alto en el pecho izquierdo. Revisa los colores, los hilos y las tallas en Apliiq antes de enviar el producto a Shopify. Si el panel de tu cuenta pide VIP para mostrar las claves de la API, puedes seguir por el personalizador. [Ayuda oficial del personalizador](https://help.apliiq.com/portal/en/kb/articles/save-order-or-add-a-product-to-your-store)

## Comprobar el acceso a la API desde GitHub

Esta opción sirve si tu cuenta ya tiene acceso a la API de Apliiq. Guarda las dos claves usando **New repository secret** en [Settings → Secrets and variables → Actions](https://github.com/jesusEMJ16/apliiq-mcp-server/settings/secrets/actions).

| Nombre del secreto | Valor que corresponde |
| --- | --- |
| `APLIIQ_APP_ID` | API Key de la Custom Store de Apliiq |
| `APLIIQ_SHARED_SECRET` | Shared Secret de esa misma tienda |

En [Actions → Apliiq](https://github.com/jesusEMJ16/apliiq-mcp-server/actions/workflows/apliiq.yml), elige **Run workflow** sobre **main**. La comprobación manual usa las dos claves solo para consultar el estilo 5053. El resultado indica si se pudo consultar y cuántas coincidencias hubo. El historial de un repositorio público puede ser visible para todos. Los archivos, comentarios, incidencias y solicitudes de cambio son lugares públicos.

## Usar el conector privado

El proceso necesita Node.js 24 para el entorno de desarrollo probado. Instala las dependencias con `npm ci`, compila con `npm run build` y ejecuta `npm test`. Usa `npm start` para iniciar el servidor.

Los secretos de GitHub Actions solo llegan al flujo de GitHub. Si ejecutas el conector en Railway, configura sus propias **Variables** en ese servicio. Necesitas las dos claves de Apliiq anteriores y un `MCP_ACCESS_TOKEN` aleatorio e independiente de al menos 32 caracteres. El cliente servidor-a-servidor debe admitir el encabezado `Authorization: Bearer <token>` al llamar a `POST /mcp`. Mantén privadas las conexiones que utilizan el token. El endpoint `/health` comprueba el proceso; la consulta de catálogo comprueba las credenciales de Apliiq.

Consulta un producto, verifica que admite bordado y selecciona los hilos y la vista que devuelve el proveedor. Registra el arte desde una URL HTTPS accesible para Apliiq. Para guardar un diseño se necesita también una imagen HTTPS de la prenda terminada en ese color, además del identificador del arte. Usa `validate_only` en `apliiq_create_design` para revisar la solicitud antes de guardarla. Apliiq confirma los SKU y la vista previa al responder.

Para comprobar el catálogo por línea de comandos:

```shell
node scripts/embroidery.cjs lookup 5053
node scripts/embroidery.cjs detail ID_DEL_PRODUCTO
```

Guarda los documentos JSON de cada color y sus comprobantes en un directorio privado. Usa `node scripts/embroidery.cjs check private/color.json` para validarlo y `node scripts/embroidery.cjs save private/color.json` para enviarlo. Si un envío se interrumpe, revisa **Saved Designs** en Apliiq antes de repetirlo. Para conservar los comprobantes del servidor entre despliegues, monta un directorio persistente y configura `APLIIQ_RECEIPT_DIR` con su ruta.

La herramienta para enviar pedidos a producción está desactivada por defecto. Su activación independiente usa `APLIIQ_ENABLE_ORDER_CREATION=true` y requiere intención de hacer pedidos reales. El guardado de diseños funciona con esa opción desactivada.

[Referencia del catálogo](https://help.apliiq.com/portal/en/kb/articles/product-api) · [Referencia del arte](https://help.apliiq.com/portal/en/kb/articles/artwork-api) · [Referencia del diseño](https://help.apliiq.com/portal/en/kb/articles/create-design)
