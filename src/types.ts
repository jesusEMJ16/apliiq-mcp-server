// ─── Products ────────────────────────────────────────────────────────────────

export interface ProductSize {
  Id: number;
  Name: string;
  Weight: string;
  PlusSize_Fee: number;
}

export interface ProductColor {
  Id: number;
  Name: string;
}

export interface ProductService {
  Id: number;
  Name: string;
  Alt_Name: string;
  AvailableColors: PrintColor[];
}

export interface PrintColor {
  HexColorCode: string;
  PantoneColorCode: string;
  EmbroideryColorCode: string;
  RBG: string;
}

export interface ProductSubscription {
  Id: number;
  Name: string;
  Type: string;
  RemainInventory: number;
  ImagePath: string;
  SavedDesign: { ProductId: number; Id: number };
  Placements: { Id: number; Name: string }[];
}

export interface ProductLocation {
  Id: number;
  Name: string;
}

export interface ApliiqProduct {
  Id: number;
  Name: string;
  SKU: string;
  Code: string;
  Price?: number;
  Currency_Code?: string;
  Description?: string;
  Features?: string;
  Benefits?: string;
  Sizes: ProductSize[];
  Colors?: ProductColor[];
  Services?: ProductService[];
  Subscriptions?: ProductSubscription[];
  Locations?: ProductLocation[];
  DetailName?: string;
}

// ─── Designs ─────────────────────────────────────────────────────────────────

export interface ApliiqDesign {
  Id: number;
  Name: string;
  ProductId: number;
  ColorId?: number;
  ImagePath?: string;
  Status?: string;
  CreatedAt?: string;
}

// ─── Orders ──────────────────────────────────────────────────────────────────

export interface ShipAddress {
  Name: string;
  Address1: string;
  Address2?: string;
  City: string;
  State: string;
  Zip: string;
  Country: string;
}

export interface CreateOrderPayload {
  DesignId: number;
  Quantity: number;
  SizeId: number;
  ColorId: number;
  ShipTo: ShipAddress;
  ShippingMethod: string;
  ExternalOrderId?: string | null;
}

export interface ApliiqOrder {
  Id: string;
  Status: string;
  CreatedAt?: string;
  Items?: OrderItem[];
  ShipTo?: ShipAddress;
  TrackingNumber?: string;
  TrackingUrl?: string;
}

export interface OrderItem {
  DesignId: number;
  Quantity: number;
  SizeId: number;
  ColorId: number;
}

export interface OrderTracking {
  OrderId: string;
  TrackingNumber?: string;
  TrackingUrl?: string;
  Carrier?: string;
  Status?: string;
  EstimatedDelivery?: string;
}

// ─── Artwork ──────────────────────────────────────────────────────────────────

export interface ArtworkUploadPayload {
  Name: string;
  FileUrl?: string;
  FileBase64?: string;
  MimeType?: string;
}

export interface ArtworkUploadResult {
  Id: number;
  Name: string;
  Url?: string;
  Status?: string;
}

// ─── MCP Response helpers ──────────────────────────────────────────────────────

export interface McpToolResponse {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}
