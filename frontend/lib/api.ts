import type {
  AlertsResponse,
  BarcodeParseResult,
  Donation,
  ExpensesResponse,
  FoodItem,
  OcrParseResult,
  Receipt,
  ReceiptMatchCandidate,
  Recipe,
  StatsResponse,
  User,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = isFormData
    ? {}
    : { "Content-Type": "application/json" };

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  let data: Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    // non-json response
  }

  if (!res.ok) {
    const msg =
      typeof data.error === "string"
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export const api = {
  auth: {
    getConfig: () =>
      request<{ google_configured: boolean; google_client_id: string | null }>(
        "/api/auth/config"
      ),
    googleLogin: (credential: string) =>
      request<{ user: User; message: string }>("/api/auth/google", {
        method: "POST",
        body: JSON.stringify({ credential }),
      }),
    me: () => request<{ user: User }>("/api/auth/me"),
    logout: () =>
      request<{ message: string }>("/api/auth/logout", { method: "POST" }),
  },
  items: {
    list: (params?: {
      search?: string;
      category?: string;
      status?: string;
      sort?: string;
      include_consumed?: boolean;
    }) => {
      const qs = new URLSearchParams();
      if (params?.search) qs.set("search", params.search);
      if (params?.category && params.category !== "All")
        qs.set("category", params.category);
      if (params?.status && params.status !== "all")
        qs.set("status", params.status);
      if (params?.sort) qs.set("sort", params.sort);
      if (params?.include_consumed) qs.set("include_consumed", "true");
      const queryStr = qs.toString();
      return request<{ items: FoodItem[]; count: number }>(
        `/api/items${queryStr ? `?${queryStr}` : ""}`
      );
    },
    create: (payload: {
      name: string;
      brand?: string | null;
      category: string;
      quantity: number;
      unit: string;
      purchase_date: string;
      mfg_date?: string | null;
      expiry_date: string;
      date_type: string;
      barcode?: string | null;
      purchase_price?: number | null;
      unit_price?: number | null;
      receipt_id?: number | null;
      receipt_item_id?: number | null;
      field_sources?: Record<string, string>;
      image_path?: string | null;
    }) =>
      request<{ item: FoodItem; message: string }>("/api/items", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    createBatch: (
      items: Array<{
        name: string;
        brand?: string | null;
        category: string;
        quantity: number;
        unit: string;
        purchase_date: string;
        mfg_date?: string | null;
        expiry_date: string;
        date_type: string;
        barcode?: string | null;
        purchase_price?: number | null;
        unit_price?: number | null;
        receipt_id?: number | null;
        receipt_item_id?: number | null;
        field_sources?: Record<string, string>;
        image_path?: string | null;
      }>
    ) =>
      request<{ items: FoodItem[]; count: number; message: string }>(
        "/api/items/batch",
        {
          method: "POST",
          body: JSON.stringify({ items }),
        }
      ),
    update: (
      id: number,
      payload: Partial<{
        name: string;
        brand: string | null;
        category: string;
        quantity: number;
        unit: string;
        purchase_date: string;
        mfg_date: string | null;
        expiry_date: string;
        date_type: string;
        barcode: string | null;
        purchase_price: number | null;
        image_path: string | null;
        mark_consumed: boolean;
        consumed_quantity: number;
      }>
    ) =>
      request<{ item: FoodItem; message: string }>(`/api/items/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    remove: (id: number) =>
      request<{ message: string }>(`/api/items/${id}`, {
        method: "DELETE",
      }),
    seed: () =>
      request<{ items: FoodItem[]; count: number; message: string }>(
        "/api/items/seed",
        { method: "POST" }
      ),
  },
  alerts: {
    list: () => request<AlertsResponse>("/api/alerts"),
    emailStatus: () =>
      request<{ email_configured: boolean; recipient: string }>(
        "/api/alerts/email-status"
      ),
    sendEmail: () =>
      request<{ message: string; recipient: string; sent_count: number }>(
        "/api/alerts/send-email",
        { method: "POST" }
      ),
  },
  recipes: {
    list: (params?: {
      dietary?: string;
      protein_max?: boolean;
      mode?: string;
    }) => {
      const qs = new URLSearchParams();
      if (params?.dietary && params.dietary !== "all")
        qs.set("dietary", params.dietary);
      if (params?.protein_max) qs.set("protein_max", "true");
      if (params?.mode) qs.set("mode", params.mode);
      const q = qs.toString();
      return request<{ recipes: Recipe[]; count: number }>(
        `/api/recipes${q ? `?${q}` : ""}`
      );
    },
    ask: (payload: {
      query: string;
      dietary?: string;
      protein_max?: boolean;
    }) =>
      request<{ recipe: Recipe }>("/api/recipes/ask", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  },
  donations: {
    list: (params?: {
      search?: string;
      category?: string;
      status?: string;
      mine?: boolean;
    }) => {
      const qs = new URLSearchParams();
      if (params?.search) qs.set("search", params.search);
      if (params?.category && params.category !== "All")
        qs.set("category", params.category);
      if (params?.status && params.status !== "all")
        qs.set("status", params.status);
      if (params?.mine) qs.set("mine", "true");
      const queryStr = qs.toString();
      return request<{ donations: Donation[]; count: number }>(
        `/api/donations${queryStr ? `?${queryStr}` : ""}`
      );
    },
    communityFeed: () =>
      request<{ available_count: number; latest_donations: Donation[] }>(
        "/api/donations/community-feed"
      ),
    create: (payload: {
      food_item_id?: number | null;
      food_name: string;
      category: string;
      quantity: number;
      unit: string;
      pickup_location: string;
      pickup_notes?: string;
      availability_date: string;
      expiry_date?: string;
      image_path?: string | null;
      safety_confirmed: boolean;
    }) =>
      request<{ donation: Donation; message: string }>("/api/donations", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (
      id: number,
      payload: Partial<{
        status: string;
        pickup_location: string;
        pickup_notes: string;
      }>
    ) =>
      request<{ donation: Donation; message: string }>(`/api/donations/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    requestInterest: (id: number, message: string) =>
      request<{ message: string }>(`/api/donations/${id}/request`, {
        method: "POST",
        body: JSON.stringify({ message }),
      }),
    updateRequest: (donationId: number, requestId: number, status: string) =>
      request<{ donation: Donation; message: string }>(
        `/api/donations/${donationId}/requests/${requestId}`,
        {
          method: "PUT",
          body: JSON.stringify({ status }),
        }
      ),
  },
  stats: {
    get: () => request<StatsResponse>("/api/stats"),
  },
  scan: {
    parseOcrText: (text: string) =>
      request<OcrParseResult>("/api/scan/ocr-text", {
        method: "POST",
        body: JSON.stringify({ text }),
      }),
    parseBarcode: (code: string) =>
      request<BarcodeParseResult>("/api/scan/barcode", {
        method: "POST",
        body: JSON.stringify({ code }),
      }),
    uploadImage: (file: File) => {
      const formData = new FormData();
      formData.append("image", file);
      return request<{ image_path: string; message: string }>(
        "/api/scan/upload",
        {
          method: "POST",
          body: formData,
        }
      );
    },
    visionStatus: () =>
      request<{ vision_configured: boolean }>("/api/scan/vision-status"),
    visionScan: (file: File) => {
      const formData = new FormData();
      formData.append("image", file);
      return request<OcrParseResult & { brand?: string }>("/api/scan/vision", {
        method: "POST",
        body: formData,
      });
    },
  },
  receipts: {
    list: () => request<{ receipts: Receipt[]; count: number }>("/api/receipts"),
    scan: (file: File | null, ocrText: string) => {
      const formData = new FormData();
      if (file) formData.append("file", file);
      if (ocrText) formData.append("ocr_text", ocrText);
      return request<{ extracted: Receipt }>("/api/receipts/scan", {
        method: "POST",
        body: formData,
      });
    },
    create: (payload: Partial<Receipt>) =>
      request<{ receipt: Receipt; message: string }>("/api/receipts", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (id: number, payload: Partial<Receipt>) =>
      request<{ receipt: Receipt; message: string }>(`/api/receipts/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    remove: (id: number) =>
      request<{ message: string }>(`/api/receipts/${id}`, { method: "DELETE" }),
    matchCandidates: (
      detections: Array<{
        id: string;
        name?: string;
        brand?: string;
        barcode?: string;
      }>
    ) =>
      request<{ matches: ReceiptMatchCandidate[] }>(
        "/api/receipts/match-candidates",
        {
          method: "POST",
          body: JSON.stringify({ detections }),
        }
      ),
    reconcile: (receiptId: number, entries: Array<Record<string, unknown>>) =>
      request<{ receipt: Receipt; created_items: FoodItem[] }>(
        `/api/receipts/${receiptId}/reconcile`,
        {
          method: "POST",
          body: JSON.stringify({ entries }),
        }
      ),
  },
  expenses: {
    get: (params?: { period?: string; start_date?: string; end_date?: string }) => {
      const qs = new URLSearchParams();
      if (params?.period) qs.set("period", params.period);
      if (params?.start_date) qs.set("start_date", params.start_date);
      if (params?.end_date) qs.set("end_date", params.end_date);
      const q = qs.toString();
      return request<ExpensesResponse>(`/api/expenses${q ? `?${q}` : ""}`);
    },
    updateBudget: (monthly_budget: number) =>
      request<{ monthly_budget: number; message: string }>(
        "/api/expenses/budget",
        {
          method: "PUT",
          body: JSON.stringify({ monthly_budget }),
        }
      ),
  },
};
