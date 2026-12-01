import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApliiqClient, handleError } from "../client";
import type { CreateOrderPayload, McpToolResponse } from "../types";

export function registerOrderTools(
  server: McpServer,
  client: ApliiqClient,
  allowOrderCreation = false
): void {
  // ── apliiq_list_orders ───────────────────────────────────────────────────
  server.registerTool(
    "apliiq_list_orders",
    {
      title: "List Apliiq Orders",
      description: `Lista órdenes de producción en tu cuenta de Apliiq con paginación.

Args:
  - page (number, optional): Página de resultados, default 1

Returns:
  Array de órdenes con id, status, tracking, items.

Examples:
  - "¿Cuántas órdenes tengo?" → apliiq_list_orders
  - "Ver página 2 de órdenes" → page: 2`,
      inputSchema: z
        .object({
          page: z
            .number()
            .int()
            .min(1)
            .default(1)
            .describe("Número de página para paginación (default: 1)"),
        })
        .strict(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ page }): Promise<McpToolResponse> => {
      try {
        const orders = await client.listOrders(page);
        const structured = {
          page,
          count: Array.isArray(orders) ? orders.length : 0,
          orders: Array.isArray(orders) ? orders : [],
        };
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

  // ── apliiq_get_order ─────────────────────────────────────────────────────
  server.registerTool(
    "apliiq_get_order",
    {
      title: "Get Apliiq Order Details",
      description: `Obtiene detalles y estado de una orden específica de Apliiq.

Args:
  - order_id (string): ID de la orden Apliiq

Returns:
  Detalles completos: status, items, dirección de envío, tracking.

Error handling:
  - 404: La orden no existe`,
      inputSchema: z
        .object({
          order_id: z
            .string()
            .min(1)
            .describe("ID de la orden Apliiq (ej. 'ORD-12345')"),
        })
        .strict(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ order_id }): Promise<McpToolResponse> => {
      try {
        const order = await client.getOrder(order_id);
        return {
          content: [{ type: "text", text: JSON.stringify(order, null, 2) }],
          structuredContent: { ...order },
        };
      } catch (error) {
        return {
          content: [{ type: "text", text: handleError(error) }],
          isError: true,
        };
      }
    }
  );

  // ── apliiq_get_order_tracking ────────────────────────────────────────────
  server.registerTool(
    "apliiq_get_order_tracking",
    {
      title: "Get Apliiq Order Tracking",
      description: `Obtiene la información de tracking y envío de una orden Apliiq.

Args:
  - order_id (string): ID de la orden

Returns:
  - tracking_number (string)
  - tracking_url (string)
  - carrier (string)
  - status (string)
  - estimated_delivery (string)`,
      inputSchema: z
        .object({
          order_id: z
            .string()
            .min(1)
            .describe("ID de la orden Apliiq"),
        })
        .strict(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ order_id }): Promise<McpToolResponse> => {
      try {
        const tracking = await client.getOrderTracking(order_id);
        return {
          content: [
            { type: "text", text: JSON.stringify(tracking, null, 2) },
          ],
          structuredContent: { ...tracking },
        };
      } catch (error) {
        return {
          content: [{ type: "text", text: handleError(error) }],
          isError: true,
        };
      }
    }
  );

  // ── apliiq_create_order ──────────────────────────────────────────────────
  if (!allowOrderCreation) return;

  server.registerTool(
    "apliiq_create_order",
    {
      title: "Create Apliiq Order",
      description: `Crea una nueva orden de producción y envío en Apliiq. ⚠️ Esta acción genera un cargo real.

Antes de usar necesitas:
  1. design_id → usa apliiq_list_designs
  2. size_id → usa apliiq_get_product para ver IDs de tallas
  3. color_id → usa apliiq_get_product para ver IDs de colores

Args:
  - design_id (number): ID del diseño a producir
  - quantity (number): Cantidad de unidades (min 1)
  - size_id (number): ID de talla del producto
  - color_id (number): ID de color del producto
  - shipping_name (string): Nombre completo del destinatario
  - shipping_address (string): Dirección de calle
  - shipping_city (string): Ciudad
  - shipping_state (string): Estado/Provincia (código 2 letras, ej. "NM")
  - shipping_zip (string): Código postal
  - shipping_country (string): País, default "US"
  - shipping_method (string): "standard" o "rush"
  - external_order_id (string, optional): Tu ID de Shopify para referencia

Returns:
  Orden creada con Id, Status, y detalles de producción.

⚠️ Destructive: Esta acción genera un cargo real en tu cuenta Apliiq.`,
      inputSchema: z
        .object({
          design_id: z.number().int().positive().describe("ID del diseño"),
          quantity: z
            .number()
            .int()
            .min(1)
            .max(500)
            .describe("Cantidad de unidades"),
          size_id: z
            .number()
            .int()
            .positive()
            .describe("ID de talla (de apliiq_get_product)"),
          color_id: z
            .number()
            .int()
            .positive()
            .describe("ID de color (de apliiq_get_product)"),
          shipping_name: z
            .string()
            .min(2)
            .describe("Nombre completo del destinatario"),
          shipping_address: z
            .string()
            .min(5)
            .describe("Dirección de calle"),
          shipping_city: z.string().min(2).describe("Ciudad"),
          shipping_state: z
            .string()
            .length(2)
            .describe("Código de estado de 2 letras (ej. 'NM', 'TX', 'CA')"),
          shipping_zip: z
            .string()
            .min(5)
            .describe("Código postal"),
          shipping_country: z
            .string()
            .length(2)
            .default("US")
            .describe("Código de país (default: 'US')"),
          shipping_method: z
            .enum(["standard", "rush"])
            .default("standard")
            .describe("Método de envío"),
          external_order_id: z
            .string()
            .optional()
            .describe("ID de tu orden Shopify para referencia cruzada"),
        })
        .strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (params): Promise<McpToolResponse> => {
      try {
        const payload: CreateOrderPayload = {
          DesignId: params.design_id,
          Quantity: params.quantity,
          SizeId: params.size_id,
          ColorId: params.color_id,
          ShipTo: {
            Name: params.shipping_name,
            Address1: params.shipping_address,
            City: params.shipping_city,
            State: params.shipping_state,
            Zip: params.shipping_zip,
            Country: params.shipping_country,
          },
          ShippingMethod: params.shipping_method,
          ExternalOrderId: params.external_order_id ?? null,
        };

        const order = await client.createOrder(payload);

        return {
          content: [
            {
              type: "text",
              text: `✅ Orden creada exitosamente:\n\n${JSON.stringify(order, null, 2)}`,
            },
          ],
          structuredContent: { ...order },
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
