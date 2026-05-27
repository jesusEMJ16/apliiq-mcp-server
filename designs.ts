import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApliiqClient, handleError } from "../client";
import type { McpToolResponse } from "../types";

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

        const summary = Array.isArray(designs)
          ? designs.map((d) => ({
              id: d.Id,
              name: d.Name,
              product_id: d.ProductId,
              status: d.Status ?? "unknown",
              image_path: d.ImagePath ?? null,
            }))
          : [];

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
          structuredContent: design as Record<string, unknown>,
        };
      } catch (error) {
        return {
          content: [{ type: "text", text: handleError(error) }],
          isError: true,
        };
      }
    }
  );
}
