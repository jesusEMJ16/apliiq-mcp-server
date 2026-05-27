import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApliiqClient, handleError } from "../client";
import type { McpToolResponse } from "../types";

export function registerArtworkTools(
  server: McpServer,
  client: ApliiqClient
): void {
  // ── apliiq_upload_artwork ────────────────────────────────────────────────
  server.registerTool(
    "apliiq_upload_artwork",
    {
      title: "Upload Artwork to Apliiq",
      description: `Sube un archivo de artwork/diseño a Apliiq para usar en productos.
Acepta URL pública o base64.

Args:
  - name (string): Nombre identificador del artwork
  - file_url (string, optional): URL pública del archivo (PNG, SVG, PDF)
  - file_base64 (string, optional): Archivo en base64
  - mime_type (string, optional): Tipo MIME del archivo

Nota: Proporciona file_url O file_base64, no ambos.

Returns:
  - id (number): ID del artwork para usar al crear diseños
  - name (string): Nombre asignado
  - url (string): URL del archivo subido
  - status (string): Estado del procesamiento`,
      inputSchema: z
        .object({
          name: z
            .string()
            .min(1)
            .max(200)
            .describe("Nombre del artwork (ej. 'chill-monkey-logo-v2')"),
          file_url: z
            .string()
            .url()
            .optional()
            .describe("URL pública del archivo de diseño"),
          file_base64: z
            .string()
            .optional()
            .describe("Archivo en base64"),
          mime_type: z
            .string()
            .optional()
            .default("image/png")
            .describe("MIME type: image/png, image/svg+xml, application/pdf"),
        })
        .strict()
        .refine(
          (data) => data.file_url !== undefined || data.file_base64 !== undefined,
          { message: "Debes proporcionar file_url o file_base64" }
        ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ name, file_url, file_base64, mime_type }): Promise<McpToolResponse> => {
      try {
        const result = await client.uploadArtwork({
          Name: name,
          FileUrl: file_url,
          FileBase64: file_base64,
          MimeType: mime_type,
        });

        return {
          content: [
            {
              type: "text",
              text: `✅ Artwork subido:\n\n${JSON.stringify(result, null, 2)}`,
            },
          ],
          structuredContent: result as Record<string, unknown>,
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
