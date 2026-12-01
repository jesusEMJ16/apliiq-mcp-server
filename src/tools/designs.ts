import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApliiqClient, handleError } from "../client";
import type { McpToolResponse } from "../types";
import { positiveId, httpsImage, validateEmbroidery, inspectSavedDesign, saveWithReceipt } from "../embroidery";

export function registerDesignTools(
  server: McpServer,
  client: ApliiqClient
): void {
  // ── apliiq_list_designs ──────────────────────────────────────────────────
  server.registerTool(
    "apliiq_list_designs",
    {
      title: "List Apliiq Designs",
      description: `Lista todos los diseños guardados en tu cuenta de Apliiq.
Los diseños son productos configurados (blank + artwork + posición) listos para ordenar.

Returns:
  Array de diseños con:
  - id (number): ID del diseño para crear órdenes
  - name (string): Nombre del diseño
  - product_id (number): ID del producto base
  - status (string): Estado del diseño
  - image_path (string): Ruta de preview

Examples:
  - "¿Cuántos diseños tengo guardados?" → apliiq_list_designs
  - "Muéstrame mis diseños de Chill Monkey" → apliiq_list_designs`,
      inputSchema: z.object({}),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (): Promise<McpToolResponse> => {
      try {
        const designs = await client.listDesigns();

        if (!Array.isArray(designs)) throw new Error("Apliiq returned an unexpected saved-design list.");
        const summary = designs.map(d => ({
          id: d.Id, name: d.Name, product_id: d.ProductId,
          status: d.Status ?? "unknown", image_path: d.ImagePath ?? null
        }));

        const structured = { total: summary.length, designs: summary };

        return {
          content: [
            { type: "text", text: JSON.stringify(structured, null, 2) },
          ],
          structuredContent: structured,
        };
      } catch (error) {
        return {
          content: [{ type: "text", text: handleError(error) }],
          isError: true,
        };
      }
    }
  );

  // ── apliiq_get_design ────────────────────────────────────────────────────
  server.registerTool(
    "apliiq_get_design",
    {
      title: "Get Apliiq Design Details",
      description: `Obtiene detalles completos de un diseño guardado en Apliiq.

Args:
  - design_id (number): ID del diseño (obtenido de apliiq_list_designs)

Returns:
  Objeto completo del diseño incluyendo product_id, colores, artwork, estado.

Examples:
  - "Dame los detalles del diseño 1234" → design_id: 1234

Error handling:
  - 404: El design_id no existe`,
      inputSchema: z
        .object({
          design_id: z
            .number()
            .int()
            .positive()
            .describe("ID del diseño Apliiq"),
        })
        .strict(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ design_id }): Promise<McpToolResponse> => {
      try {
        const design = await client.getDesign(design_id);
        return {
          content: [{ type: "text", text: JSON.stringify(design, null, 2) }],
          structuredContent: { ...design },
        };
      } catch (error) {
        return {
          content: [{ type: "text", text: handleError(error) }],
          isError: true,
        };
      }
    }
  );

  server.registerTool("apliiq_create_design", {
    title: "Save an embroidery design",
    description: "Save one embroidered garment color in Apliiq. Use supplier IDs from catalog details, a registered artwork, and a finished-garment mockup for this specific color. Include physical dimensions and placement in production_note. validate_only checks without saving. Saving does not submit an order or publish to Shopify. Check Saved Designs after an interrupted submission.",
    inputSchema: z.strictObject({
      product_id: positiveId,
      product_code: z.string().trim().min(1),
      color_id: positiveId,
      name: z.string().trim().min(1),
      location_id: positiveId,
      mockup_url: httpsImage,
      artwork_id: positiveId,
      thread_colors: z.array(z.string().regex(/^#[0-9a-f]{6}$/i)).min(1).max(6),
      production_note: z.string().trim().min(1),
      validate_only: z.boolean().optional()
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  }, async (args): Promise<McpToolResponse> => {
    try {
      const product = await client.getProduct(args.product_id);
      const payload = validateEmbroidery({
        ProductId: args.product_id, ProductCode: args.product_code, Name: args.name, ColorId: args.color_id,
        Locations: [{ Id: args.location_id, ImagePath: args.mockup_url, Artworks: [{
          Id: args.artwork_id, Service: "embroidery", PrintColors: args.thread_colors.join(","), Note: args.production_note
        }] }]
      }, product);
      if (args.validate_only) {
        const checked = { status: "validated", design: payload };
        return { content: [{ type: "text", text: JSON.stringify(checked) }], structuredContent: checked };
      }
      const design = await saveWithReceipt(client, payload);
      const { confirmed, complete } = inspectSavedDesign(design);
      if (!complete) {
        const partial = { status: "needs_review", id: confirmed ? design.Id : null,
          message: "Check the saved design in Apliiq. The provider did not confirm the complete set of identifiers, variant SKUs and mockup." };
        return { content: [{ type: "text", text: JSON.stringify(partial) }], structuredContent: partial, isError: true };
      }
      const saved = { status: "saved", id: design.Id, variants: design.Variants, locations: design.Locations };
      return { content: [{ type: "text", text: JSON.stringify(saved) }], structuredContent: saved };
    } catch (error) {
      return { content: [{ type: "text", text: handleError(error) }], isError: true };
    }
  });
}
