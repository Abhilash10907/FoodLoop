import type {
  AlertsResponse,
  BarcodeParseResult,
  CookingSession,
  CookingTimerState,
  Donation,
  ExpensesResponse,
  FoodItem,
  OcrParseResult,
  Receipt,
  ReceiptMatchCandidate,
  Recipe,
  ShoppingListItem,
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
      expiry_date?: string | null;
      has_printed_expiry?: boolean;
      freshness_reminder_date?: string | null;
      storage_type?: string;
      auto_suggest_freshness?: boolean;
      date_type?: string;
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
    suggestFreshness: (params: {
      name: string;
      category: string;
      storage_type: string;
      purchase_date?: string;
    }) => {
      const qs = new URLSearchParams({
        name: params.name,
        category: params.category,
        storage_type: params.storage_type,
      });
      if (params.purchase_date) qs.set("purchase_date", params.purchase_date);
      return request<{ suggested_date: string | null; is_estimate: boolean }>(
        `/api/items/suggest-freshness?${qs.toString()}`
      );
    },
    staples: () =>
      request<{
        staples: import("./types").UserPantryStaple[];
        suggested_defaults: string[];
      }>("/api/items/staples"),
    upsertStaple: (name: string, is_available = true) =>
      request<{ staple: import("./types").UserPantryStaple }>("/api/items/staples", {
        method: "POST",
        body: JSON.stringify({ name, is_available }),
      }),
    toggleStaple: (id: number, is_available: boolean) =>
      request<{ staple: import("./types").UserPantryStaple }>(
        `/api/items/staples/${id}`,
        {
          method: "PUT",
          body: JSON.stringify({ is_available }),
        }
      ),
    deleteStaple: (id: number) =>
      request<{ message: string }>(`/api/items/staples/${id}`, {
        method: "DELETE",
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
        expiry_date: string | null;
        has_printed_expiry?: boolean;
        freshness_reminder_date?: string | null;
        storage_type?: string;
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
        expiry_date: string | null;
        has_printed_expiry?: boolean;
        freshness_reminder_date?: string | null;
        storage_type?: string;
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
      search?: string;
      category?: string;
      categories?: string[];
      cuisine?: string;
      difficulty?: string;
      difficulties?: string[];
      nutrition?: string[];
      max_prep_minutes?: number;
    }) => {
      const qs = new URLSearchParams();
      if (params?.dietary && params.dietary !== "all")
        qs.set("dietary", params.dietary);
      if (params?.protein_max) qs.set("protein_max", "true");
      if (params?.mode) qs.set("mode", params.mode);
      if (params?.search) qs.set("search", params.search);
      if (params?.categories && params.categories.length > 0) {
        qs.set("categories", params.categories.join(","));
      } else if (params?.category && params.category !== "All") {
        qs.set("category", params.category);
      }
      if (params?.cuisine && params.cuisine !== "All")
        qs.set("cuisine", params.cuisine);
      if (params?.difficulties && params.difficulties.length > 0) {
        qs.set("difficulties", params.difficulties.join(","));
      } else if (params?.difficulty && params.difficulty !== "All") {
        qs.set("difficulty", params.difficulty);
      }
      if (params?.nutrition && params.nutrition.length > 0) {
        qs.set("nutrition", params.nutrition.join(","));
      }
      if (params?.max_prep_minutes)
        qs.set("max_prep_minutes", String(params.max_prep_minutes));
      const q = qs.toString();
      return request<{
        recipes: Recipe[];
        count: number;
        closest_alternatives?: Recipe[];
        sources_used?: string[];
        limited_results_note?: string | null;
        ai_fallback_available?: boolean;
        query_interpretation?: {
          max_minutes: number | null;
          category: string | null;
          dietary: string | null;
          nutrition: string[];
          difficulty: string | null;
          keywords: string[];
        } | null;
      }>(`/api/recipes${q ? `?${q}` : ""}`);
    },
    getById: (id: string) => request<{ recipe: Recipe }>(`/api/recipes/${id}`),
    savedList: () => request<{ saved: import("./types").SavedRecipe[] }>("/api/recipes/saved"),
    saveFavorite: (payload: {
      recipe_id: string;
      recipe_name: string;
      source?: string;
      image_url?: string;
      recipe_snapshot?: Recipe;
    }) =>
      request<{ saved: import("./types").SavedRecipe; message: string }>(
        "/api/recipes/saved",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      ),
    removeFavorite: (recipeId: string) =>
      request<{ message: string }>(`/api/recipes/saved/${encodeURIComponent(recipeId)}`, {
        method: "DELETE",
      }),
    ask: (payload: {
      query: string;
      dietary?: string;
      protein_max?: boolean;
    }) =>
      request<{ recipe: Recipe }>("/api/recipes/ask", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    chat: (payload: {
      message: string;
      recipe_name?: string;
      current_step?: string;
      ingredients?: string[];
      image?: File | null;
    }) => {
      const formData = new FormData();
      formData.append("message", payload.message);
      if (payload.recipe_name) formData.append("recipe_name", payload.recipe_name);
      if (payload.current_step) formData.append("current_step", payload.current_step);
      if (payload.ingredients?.length) {
        formData.append("ingredients", payload.ingredients.join(", "));
      }
      if (payload.image) formData.append("image", payload.image);
      return request<{ reply: string; used_vision: boolean }>(
        "/api/recipes/chat",
        {
          method: "POST",
          body: formData,
        }
      );
    },
    getSessions: () =>
      request<{
        active_session: CookingSession | null;
        history: CookingSession[];
        shopping_list: ShoppingListItem[];
      }>("/api/recipes/sessions"),
    startSession: (payload: {
      recipe_id: string;
      recipe_name: string;
      recipe_snapshot?: Recipe;
      servings?: number;
      current_step?: number;
    }) =>
      request<{ session: CookingSession }>("/api/recipes/sessions", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    updateSession: (
      sessionId: number,
      payload: Partial<{
        current_step: number;
        completed_steps: number[];
        checked_ingredients: string[];
        servings: number;
        timers_state: CookingTimerState[];
        status: "active" | "completed" | "abandoned";
      }>
    ) =>
      request<{ session: CookingSession }>(`/api/recipes/sessions/${sessionId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    finishSession: (
      sessionId: number,
      used_items: Array<{ item_id: number; quantity_used: number }>
    ) =>
      request<{ session: CookingSession; message: string }>(
        `/api/recipes/sessions/${sessionId}/finish`,
        {
          method: "POST",
          body: JSON.stringify({ used_items }),
        }
      ),
    addShoppingItems: (
      items: Array<{ name: string; quantity?: number; unit?: string }>,
      recipe_id?: string
    ) =>
      request<{ items: ShoppingListItem[]; message: string }>(
        "/api/recipes/shopping-list",
        {
          method: "POST",
          body: JSON.stringify({ items, recipe_id }),
        }
      ),
    toggleShoppingItem: (itemId: number, purchased: boolean) =>
      request<{ item: ShoppingListItem }>(
        `/api/recipes/shopping-list/${itemId}`,
        {
          method: "PUT",
          body: JSON.stringify({ purchased }),
        }
      ),
    deleteShoppingItem: (itemId: number) =>
      request<{ message: string }>(`/api/recipes/shopping-list/${itemId}`, {
        method: "DELETE",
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
    labelSheet: (file: File, ocrText = "") => {
      const formData = new FormData();
      formData.append("file", file);
      if (ocrText) formData.append("ocr_text", ocrText);
      return request<{
        items: Array<{
          product_name: string;
          name_confidence: "high" | "medium" | "low" | "none";
          brand: string;
          category: string;
          quantity: number;
          unit: string;
          mfg_date: string;
          expiry_date: string;
          date_type: "Expiry" | "Use By" | "Best Before";
          barcode: string;
        }>;
        count: number;
      }>("/api/scan/label-sheet", {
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
