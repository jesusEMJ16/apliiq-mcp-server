import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApliiqClient, handleError } from "../client";
import { CHARACTER_LIMIT } from "../constants";
import type { ApliiqProduct, McpToolResponse } from "../types";

export function registerProductTools(
  server: McpServer,
  client: ApliiqClient
): void {
  // ── apliiq_list_products ─────────────────────────────────────────────────
  server.registerTool(
    "apliiq_list_products",
    {
      title: "List Apliiq Products",
      description: `Lista todos los productos/blanks disponibles en el catálogo de Apliiq.

Returns:
  Array de productos con:
  - id (number): ID del producto para usar en otros endpoints
  - name (string): Nombre del producto
  - sku (string): SKU del fabricante
  - code (string): Código interno Apliiq
  - price (number): Precio base en USD
  - sizes (string[]): Tallas disponibles

Examples:
  - "¿Qué playeras oversized tienen?" → apliiq_list_products
  - "Lista todos los productos" → apliiq_list_products

Error handling:
  - 401: Credenciales inválidas
  - 429: Rate limit excedido`,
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
        const products = await client.listProducts();

        const summary = products.map((p: ApliiqProduct) => ({
          id: p.Id,
          name: p.Name,
          sku: p.SKU,
          code: p.Code,
          price_usd: p.Price ?? null,
          sizes: p.Sizes?.map((s) => s.Name) ?? [],
        }));

        const structured = { total: summary.length, products: summary };
        let text = JSON.stringify(structured, null, 2);

        if (text.length > CHARACTER_LIMIT) {
          const half = summary.slice(0, Math.ceil(summary.length / 2));
          text = JSON.stringify(
            {
              total: summary.length,
              products: half,
              truncated: true,
              message: `Mostrando ${half.length} de ${summary.length}. Usa apliiq_get_product con un ID específico para más detalles.`,
            },
            null,
            2
          );
        }

        return {
          content: [{ type: "text", text }],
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

  // ── apliiq_get_product ────────────────────────────────────────────────────
  server.registerTool(
    "apliiq_get_product",
    {
      title: "Get Apliiq Product Details",
      description: `Obtiene información completa de un producto Apliiq: colores, tallas, servicios de impresión y precio.

Args:
  - product_id (number): ID del producto (obtenido de apliiq_list_products)

Returns:
  Objeto completo con:
  - name, sku, price, description
  - sizes[]: [{Id, Name, Weight, PlusSize_Fee}]
  - colors[]: [{Id, Name}]
  - services[]: [{Id, Name, Alt_Name, AvailableColors}]
  - locations[]: [{Id, Name}] — posiciones de impresión (Front, Back, etc.)

Examples:
  - "Dame detalles del producto 5069" → product_id: 5069
  - "¿Qué colores tiene el AS Colour oversized?" → buscar por ID primero

Error handling:
  - 404: El product_id no existe`,
      inputSchema: z
        .object({
          product_id: z
            .number()
            .int()
            .positive()
            .describe("ID del producto Apliiq (ej. 162, 5069)"),
        })
        .strict(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ product_id }): Promise<McpToolResponse> => {
      try {
        const product = await client.getProduct(product_id);

        // Build a clean summary for the response
        const summary = {
          id: product.Id,
          name: product.Name,
          sku: product.SKU,
          price_usd: product.Price ?? null,
          description: product.Description ?? "",
          sizes: product.Sizes?.map((s) => ({
            id: s.Id,
            name: s.Name,
            plus_size_fee: s.PlusSize_Fee,
          })) ?? [],
          colors: product.Colors?.map((c) => ({
            id: c.Id,
            name: c.Name,
          })) ?? [],
          print_services: product.Services?.map((s) => ({
            id: s.Id,
            name: s.Name,
          })) ?? [],
          print_locations: product.Locations?.map((l) => ({
            id: l.Id,
            name: l.Name,
          })) ?? [],
        };

        return {
          content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
          structuredContent: summary,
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
