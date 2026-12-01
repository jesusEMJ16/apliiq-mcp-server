const fs = require("node:fs/promises");

const usage = `Run after npm run build:
  node scripts/embroidery.cjs lookup STYLE_CODE
  node scripts/embroidery.cjs detail PRODUCT_ID
  node scripts/embroidery.cjs check REQUEST.json
  node scripts/embroidery.cjs save REQUEST.json

Supply one Apliiq /v1/Design JSON document per garment color with Name, ProductId,
ProductCode, ColorId and one Locations entry. Its ImagePath must show the finished
garment. Use a saved artwork Id, Service "embroidery", comma-separated PrintColors
and a Note with physical dimensions and placement.
See https://help.apliiq.com/portal/en/kb/articles/create-design.
The save command creates REQUEST.json.receipt locally before submitting once.`;

function positiveId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function requireOnlyFields(value, allowed) {
  if (Object.keys(value).some(key => !allowed.includes(key))) {
    throw new Error("This command supports one plain embroidery design. Check the supported fields in --help.");
  }
}

function validate(request, product) {
  if (!positiveId(request.ProductId) || product.Id !== request.ProductId ||
      !product.Code || product.Code !== request.ProductCode || !request.Name?.trim()) {
    throw new Error("Confirm the product ID, product code and design name.");
  }
  if (!positiveId(request.ColorId) || !product.Colors?.some(color => color.Id === request.ColorId)) {
    throw new Error("This garment color is not in the product catalog response.");
  }
  const [view] = request.Locations ?? [];
  const [art] = view?.Artworks ?? [];
  if (request.Locations?.length !== 1 || view?.Artworks?.length !== 1 ||
      !positiveId(view.Id) || !product.Locations?.some(location => location.Id === view.Id) ||
      !positiveId(art?.Id) || art.Service !== "embroidery" || !art.Note?.trim()) {
    throw new Error("Use one verified view, one saved embroidery artwork and a production note.");
  }
  requireOnlyFields(request, ["ProductId", "ProductCode", "Name", "ColorId", "Locations"]);
  requireOnlyFields(view, ["Id", "ImagePath", "Artworks"]);
  requireOnlyFields(art, ["Id", "Service", "PrintColors", "Note"]);
  const mockup = new URL(view.ImagePath);
  if (mockup.protocol !== "https:" || !mockup.hostname || mockup.username || mockup.password) {
    throw new Error("ImagePath must be an HTTPS URL for a finished-garment mockup.");
  }
  const available = product.Services?.find(service => service.Alt_Name === "embroidery")?.AvailableColors ?? [];
  const threads = (art.PrintColors ?? "").split(",").map(color => color.trim().toLowerCase());
  if (threads.length > 6 || threads.some(color =>
    !/^#[0-9a-f]{6}$/.test(color) || !available.some(thread => thread.HexColorCode?.toLowerCase() === color))) {
    throw new Error("Choose one to six thread hex codes from this product's embroidery palette.");
  }
  return {
    ProductId: product.Id, ProductCode: product.Code, ColorId: request.ColorId, Name: request.Name,
    Locations: [{ Id: view.Id, ImagePath: view.ImagePath, Artworks: [
      { Id: art.Id, Service: "embroidery", Note: art.Note, PrintColors: threads.join(",") }
    ] }]
  };
}

async function run(client, command, argument) {
  if (command === "lookup") {
    const { Products } = await client.getProductsByStyle(argument);
    return Products.map(({ Id, Code, Name, SKU }) => ({ Id, Code, Name, SKU }));
  }
  if (command === "detail") {
    const id = Number(argument);
    if (!positiveId(id)) throw new Error("Enter a numeric product ID.");
    const { Id, Code, Name, Colors, Sizes, Services, Locations } = await client.getProduct(id);
    return { Id, Code, Name, Colors, Sizes, Locations, Embroidery: Services?.find(s => s.Alt_Name === "embroidery") };
  }
  if (command !== "check" && command !== "save") throw new Error(usage);
  const request = JSON.parse(await fs.readFile(argument, "utf8"));
  if (!positiveId(request.ProductId)) throw new Error("Enter a valid ProductId.");
  const product = await client.getProduct(request.ProductId);
  const payload = validate(request, product);
  if (command === "check") return payload;

  const receipt = argument + ".receipt";
  await fs.writeFile(receipt, JSON.stringify({ status: "submitted-or-pending", name: payload.Name, color: payload.ColorId }), { flag: "wx", mode: 0o600 });
  const result = await client.saveEmbroidery(payload);
  await fs.writeFile(receipt, JSON.stringify(result, null, 2), "utf8");
  if (!positiveId(result?.Id) || !Array.isArray(result.Variants) || !result.Variants.length ||
      result.Variants.some(variant => !variant.Name || !variant.SKU) ||
      !result.Locations?.some(view => view.ImagePath)) {
    throw new Error("Apliiq returned an incomplete design response. Check the receipt and your saved designs before retrying.");
  }
  return { Id: result.Id, Variants: result.Variants, receipt };
}

module.exports = { run };
if (require.main === module) {
  const [command, argument, ...extra] = process.argv.slice(2);
  if (!argument || extra.length || !["lookup", "detail", "check", "save"].includes(command)) {
    console.log(usage);
    process.exitCode = command === "--help" ? 0 : 1;
  } else if (!process.env.APLIIQ_APP_ID || !process.env.APLIIQ_SHARED_SECRET) {
    console.error("Configure the two Apliiq credentials in the private runtime.");
    process.exitCode = 1;
  } else {
    const { ApliiqClient } = require("../dist/client.js");
    const client = new ApliiqClient(process.env.APLIIQ_APP_ID, process.env.APLIIQ_SHARED_SECRET);
    run(client, command, argument)
      .then(result => console.log(JSON.stringify(result, null, 2)))
      .catch(error => {
        console.error(error.code === "EEXIST" ? "A receipt exists. Check saved designs before retrying." : error.message);
        process.exitCode = 1;
      });
  }
}
