import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApliiqClient, handleError } from "../client";
import type { McpToolResponse } from "../types";

export function registerProductTools(server: McpServer, client: ApliiqClient): void {
  const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  server.registerTool("apliiq_list_products", {
    title: "List Apliiq Products",
    description: "Browse one page of blank garments, or find a manufacturer's style code such as 5053. The returned IDs identify catalog products, not sellable variants.",
    inputSchema: z.strictObject({
      page: z.number().int().positive().optional(),
      page_size: z.number().int().min(1).max(100).optional(),
      style_code: z.string().trim().min(1).max(150).optional()
    }),
    annotations
  }, async ({ page, page_size, style_code }): Promise<McpToolResponse> => {
    try {
      if (style_code && (page !== undefined || page_size !== undefined)) {
        throw new Error("Use style_code by itself, or select a page and page_size.");
      }
      const current = page ?? 1;
      const limit = page_size ?? 25;
      const matches = style_code ? (await client.getProductsByStyle(style_code)).Products : await client.listProducts(current, limit);
      const products = matches.map(product => ({
        id: product.Id, name: product.Name, sku: product.SKU, code: product.Code,
        price_usd: product.Currency_Code && product.Currency_Code !== "USD" ? null : product.Price ?? null,
        sizes: product.Sizes?.map(size => size.Name) ?? []
      }));
      const structured = { total: products.length, products,
        ...(style_code ? { style_code } : { page: current, page_size: limit, next_page: products.length === limit ? current + 1 : null }) };
      return { content: [{ type: "text", text: JSON.stringify(structured) }], structuredContent: structured };
    } catch (error) {
      return { content: [{ type: "text", text: handleError(error) }], isError: true };
    }
  });

  server.registerTool("apliiq_get_product", {
    title: "Get Apliiq Product Details",
    description: "Read a garment's supplier IDs, offered colors and sizes, decoration views and embroidery thread hex codes. Catalog options do not indicate inventory for every color/size combination.",
    inputSchema: z.strictObject({ product_id: z.number().int().positive() }),
    annotations
  }, async ({ product_id }): Promise<McpToolResponse> => {
    try {
      const p = await client.getProduct(product_id);
      const summary = {
        id: p.Id, name: p.Name, code: p.Code, sku: p.SKU, description: p.Description ?? "",
        features: p.Features ?? "", benefits: p.Benefits ?? "",
        price_usd: p.Currency_Code && p.Currency_Code !== "USD" ? null : p.Price ?? null,
        sizes: p.Sizes?.map(s => ({ id: s.Id, name: s.Name, weight: s.Weight, plus_size_fee: s.PlusSize_Fee })) ?? [],
        colors: p.Colors?.map(c => ({ id: c.Id, name: c.Name })) ?? [],
        print_services: p.Services?.map(s => ({ id: s.Id, name: s.Name, code: s.Alt_Name,
          ...(s.Alt_Name?.toLowerCase() === "embroidery" ? {
            threads: s.AvailableColors?.map(c => ({ hex: c.HexColorCode, name: c.EmbroideryColorCode })) ?? []
          } : {}) })) ?? [],
        print_locations: p.Locations?.map(l => ({ id: l.Id, name: l.Name })) ?? []
      };
      return { content: [{ type: "text", text: JSON.stringify(summary) }], structuredContent: summary };
    } catch (error) {
      return { content: [{ type: "text", text: handleError(error) }], isError: true };
    }
  });
}
