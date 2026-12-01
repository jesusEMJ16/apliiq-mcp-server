import { APLIIQ_BASE_URL } from "./constants";
import { buildAuthHeader } from "./auth";
import type {
  ApliiqProduct,
  EmbroideryRequest,
  ApliiqDesign,
  ApliiqOrder,
  OrderTracking,
  CreateOrderPayload,
  ArtworkUploadPayload,
  ArtworkUploadResult,
} from "./types";

export class ApliiqClient {
  private appId: string;
  private sharedSecret: string;

  constructor(appId: string, sharedSecret: string) {
    this.appId = appId;
    this.sharedSecret = sharedSecret;
  }

  // �� Core request method ��������������������������������������������������

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    endpoint: string,
    body?: unknown
  ): Promise<T> {
    const bodyStr = body ? JSON.stringify(body) : "";
    const authHeader = buildAuthHeader(this.appId, this.sharedSecret, bodyStr);

    const options: RequestInit = {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: authHeader,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
    };

    if (body) {
      options.body = bodyStr;
    }

    const res = await fetch(`${APLIIQ_BASE_URL}${endpoint}`, options);

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ApliiqApiError(res.status, endpoint, text);
    }

    const text = await res.text();
    if (!text) return {} as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new Error("Apliiq returned a response that could not be read as JSON.");
    }
  }

  // �� Products �������������������������������������������������������������

  async listProducts(page = 1, pageSize = 25): Promise<ApliiqProduct[]> {
    const query = new URLSearchParams({ PageNumber: String(page), PageSize: String(pageSize) });
    return (await this.productResults(query)).Products;
  }

  private async productResults(query: URLSearchParams): Promise<{ Products: ApliiqProduct[] }> {
    const data = await this.request<{ Products?: ApliiqProduct[] } | ApliiqProduct[]>("GET", `/v1/Products?${query}`);
    const products = Array.isArray(data) ? data : data?.Products;
    if (!Array.isArray(products)) throw new Error("Apliiq returned an unexpected catalog response.");
    return { Products: products };
  }

  async getProduct(productId: number): Promise<ApliiqProduct> {
    const product = await this.request<ApliiqProduct>("GET", `/v1/Product/${productId}`);
    if (product?.Id !== productId || !product.Code) throw new Error("Apliiq did not return the requested product.");
    return product;
  }

  getProductsByStyle(styleCode: string): Promise<{ Products: ApliiqProduct[] }> {
    const query = new URLSearchParams({ StyleCode: styleCode });
    return this.productResults(query);
  }

  // �� Artwork ��������������������������������������������������������������

  uploadArtwork(payload: ArtworkUploadPayload): Promise<ArtworkUploadResult> {
    return this.request<ArtworkUploadResult>("POST", "/v1/Artwork", payload);
  }

  // �� Designs ��������������������������������������������������������������

  listDesigns(): Promise<ApliiqDesign[]> {
    return this.request<ApliiqDesign[]>("GET", "/api/Design");
  }

  getDesign(designId: number): Promise<ApliiqDesign> {
    return this.request<ApliiqDesign>("GET", `/api/Design/${designId}`);
  }

  saveEmbroidery(payload: EmbroideryRequest): Promise<ApliiqDesign> {
    return this.request("POST", "/v1/Design", payload);
  }

  // �� Orders ���������������������������������������������������������������

  createOrder(payload: CreateOrderPayload): Promise<ApliiqOrder> {
    return this.request<ApliiqOrder>("POST", "/api/Order", payload);
  }

  getOrder(orderId: string): Promise<ApliiqOrder> {
    return this.request<ApliiqOrder>("GET", `/api/Order/${orderId}`);
  }

  listOrders(page = 1): Promise<ApliiqOrder[]> {
    return this.request<ApliiqOrder[]>("GET", `/api/Order?page=${page}`);
  }

  getOrderTracking(orderId: string): Promise<OrderTracking> {
    return this.request<OrderTracking>("GET", `/api/Order/${orderId}/tracking`);
  }

  // �� Store �����������������������������������������������������������������

  getStoreProducts(): Promise<unknown[]> {
    return this.request<unknown[]>("GET", "/api/StoreProduct");
  }
}

// �� Error class ��������������������������������������������������������������

export class ApliiqApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly endpoint: string,
    public readonly body: string
  ) {
    super(`Apliiq API ${status} on ${endpoint.split("?")[0]}`);
    this.name = "ApliiqApiError";
  }
}

// �� Shared error handler ������������������������������������������������������

export function handleError(error: unknown): string {
  if (error instanceof ApliiqApiError) {
    switch (error.status) {
      case 401:
        return "Error 401 Unauthorized - verifica tu APP_ID y SHARED_SECRET en apliiq.com/verified/stores.";
      case 403:
        return "Error 403 Forbidden - no tienes permiso para este recurso.";
      case 404:
        return `Error 404 Not Found - el recurso no existe en ${error.endpoint}. Verifica el ID.`;
      case 429:
        return "Error 429 Rate Limit - demasiadas solicitudes, espera un momento.";
      default:
        return error.message;
    }
  }
  return `Error inesperado: ${error instanceof Error ? error.message : String(error)}`;
}
