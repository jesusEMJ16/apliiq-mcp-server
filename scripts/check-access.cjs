const { ApliiqClient } = require("../dist/client.js");

async function checkCatalog() {
  const { APLIIQ_APP_ID: id, APLIIQ_SHARED_SECRET: secret } = process.env;
  if (!id || !secret) {
    console.error("Para comprobar la API necesitas ambas claves en el entorno. Para preparar La Llave sin claves, abre room-key.html.");
    process.exitCode = 1;
    return;
  }
  const client = new ApliiqClient(id, secret);
  const { Products } = await client.getProductsByStyle("5053");
  if (!Array.isArray(Products)) throw new Error("Unexpected catalog response");
  console.log(Products.length
    ? `Conexión confirmada. Apliiq devolvió ${Products.length} coincidencia(s) para el estilo 5053.`
    : "Conexión confirmada. El catálogo no devolvió coincidencias para el estilo 5053.");
}

// Workflow logs can be public. Limit output to a count or an HTTP status.
checkCatalog().catch(error => {
  const status = Number.isInteger(error.status) ? ` (HTTP ${error.status})` : "";
  console.error(`No se pudo confirmar el acceso al catálogo de Apliiq${status}.`);
  process.exitCode = 1;
});
