import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ApliiqClient } from "./client";
import { z } from "zod";
import type { ApliiqProduct, ApliiqDesign, EmbroideryRequest } from "./types";

export const positiveId = z.number().int().positive();
export const httpsImage = z.url({ protocol: /^https$/ }).pipe(z.string().refine(value => {
  const url = new URL(value);
  return !url.username && !url.password;
}, "Use an HTTPS image URL without embedded credentials."));

const plainArtwork = z.strictObject({
  Id: positiveId,
  Service: z.literal("embroidery"),
  PrintColors: z.string(),
  Note: z.string().trim().min(1)
});

const requestSchema = z.strictObject({
  ProductId: positiveId,
  ProductCode: z.string().trim().min(1),
  ColorId: positiveId,
  Name: z.string().trim().min(1),
  Locations: z.array(z.strictObject({
    Id: positiveId,
    ImagePath: httpsImage,
    Artworks: z.array(plainArtwork).length(1)
  })).length(1)
});

export function validateEmbroidery(request: unknown, product: ApliiqProduct): EmbroideryRequest {
  const result = requestSchema.safeParse(request);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`Check ${issue.path.join(".") || "request"}: ${issue.message}`);
  }
  const payload = result.data;
  if (product.Id !== payload.ProductId || product.Code !== payload.ProductCode) {
    throw new Error("Confirm the product ID and product code against the catalog.");
  }
  if (!product.Colors?.some(color => color.Id === payload.ColorId)) {
    throw new Error("This garment color is not in the product catalog response.");
  }
  const [view] = payload.Locations;
  if (!product.Locations?.some(location => location.Id === view.Id)) {
    throw new Error("This view is not in the product catalog response.");
  }
  const [art] = view.Artworks;
  const palette = product.Services?.find(service => service.Alt_Name?.toLowerCase() === "embroidery")?.AvailableColors ?? [];
  const available = new Set(palette.map(color => color.HexColorCode?.toLowerCase()));
  const threads = art.PrintColors.split(",").map(thread => thread.trim().toLowerCase());
  if (threads.length > 6 || new Set(threads).size !== threads.length ||
      threads.some(thread => !/^#[0-9a-f]{6}$/.test(thread) || !available.has(thread))) {
    throw new Error("Choose one to six distinct thread hex codes from this product's embroidery palette.");
  }
  art.PrintColors = threads.join(",");
  return payload;
}

export function inspectSavedDesign(result: ApliiqDesign) {
  const confirmed = Number.isSafeInteger(result?.Id) && result.Id > 0;
  const hasVariants = Array.isArray(result?.Variants) && result.Variants.length > 0 &&
    result.Variants.every(variant => variant?.Name && variant.SKU);
  const hasMockup = result?.Locations?.some(view => typeof view?.ImagePath === "string" && view.ImagePath.trim());
  return { confirmed, complete: Boolean(confirmed && hasVariants && hasMockup) };
}

/** Keep a single submission per identical request on this installation. A mounted directory survives redeployments. */
export async function saveWithReceipt(client: Pick<ApliiqClient, "saveEmbroidery">, payload: EmbroideryRequest) {
  const directory = process.env.APLIIQ_RECEIPT_DIR || join(tmpdir(), "apliiq-mcp-designs");
  const key = createHash("sha256").update(JSON.stringify([process.env.APLIIQ_APP_ID ?? "", payload])).digest("hex");
  const file = join(directory, key + ".json");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  try {
    await writeFile(file, JSON.stringify({ state: "pending" }), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    let receipt;
    try { receipt = JSON.parse(await readFile(file, "utf8")); } catch { /* another caller may be writing */ }
    if (receipt?.state === "saved" && inspectSavedDesign(receipt.design).complete) return receipt.design as ApliiqDesign;
    const id = Number.isSafeInteger(receipt?.design?.Id) ? ` (ID ${receipt.design.Id})` : "";
    throw new Error(`An earlier submission needs verification${id}. Check Saved Designs before any further submission.`);
  }
  const design = await client.saveEmbroidery(payload);
  const state = inspectSavedDesign(design).complete ? "saved" : "verify";
  const temp = file + ".tmp";
  await writeFile(temp, JSON.stringify({ state, design }), { mode: 0o600 });
  await rename(temp, file);
  return design;
}
