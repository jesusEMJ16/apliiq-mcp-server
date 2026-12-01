import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApliiqClient, handleError } from "../client";
import { httpsImage } from "../embroidery";
import type { McpToolResponse } from "../types";

export function registerArtworkTools(server: McpServer, client: ApliiqClient): void {
  server.registerTool("apliiq_upload_artwork", {
    title: "Upload Artwork to Apliiq",
    description: "Register a production artwork from an HTTPS image URL downloadable by Apliiq. Returns the provider's numeric artwork Id. Submit artwork once; designs in multiple garment colors can reuse that Id.",
    inputSchema: z.strictObject({
      name: z.string().trim().min(1).max(50),
      file_url: httpsImage,
      // Older clients sent a MIME hint. The provider detects the type from the URL.
      mime_type: z.string().optional()
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  }, async ({ name, file_url }): Promise<McpToolResponse> => {
    try {
      const result = await client.uploadArtwork({ Name: name, ImagePath: file_url });
      if (!Number.isSafeInteger(result?.Id) || result.Id <= 0) {
        throw new Error("Apliiq did not return an artwork Id. Check saved artwork before uploading again.");
      }
      return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: { ...result } };
    } catch (error) {
      return { content: [{ type: "text", text: handleError(error) }], isError: true };
    }
  });
}
