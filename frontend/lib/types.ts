export type StorageType = "Room Temperature" | "Refrigerator" | "Freezer";

export type ExpiryStatus =
  | "fresh"
  | "expiring_soon"
  | "expired"
  | "no_printed_expiry"
  | "freshness_check_due";

export type DateType = "Expiry" | "Use By" | "Best Before";

export const FOOD_STORAGE_TYPES: StorageType[] = [
  "Room Temperature",
  "Refrigerator",
  "Freezer",
];

export const FOOD_CATEGORIES = [
  "Dairy",
  "Vegetables",
  "Fruits",
  "Grains",
  "Snacks",
  "Beverages",
  "Meat and Seafood",
  "Other",
] as const;

export const FOOD_UNITS = [
  "pcs",
  "kg",
  "g",
  "L",
  "ml",
  "pack",
  "bottle",
  "box",
  "bunch",
] as const;

export interface User {
  id: number;
  google_id: string;
  name: string;
  email: string;
  profile_image: string | null;
  created_at: string | null;
}

export interface FoodItem {
  id: number;
  user_id: number;
  name: string;
  brand?: string | null;
  category: string;
  quantity: number;
  initial_quantity?: number;
  unit: string;
  purchase_date: string;
  mfg_date?: string | null;
  expiry_date: string | null;
  has_printed_expiry?: boolean;
  freshness_reminder_date?: string | null;
  storage_type?: StorageType;
  date_type: DateType;
  barcode: string | null;
  purchase_price?: number | null;
  unit_price?: number | null;
  receipt_id?: number | null;
  receipt_item_id?: number | null;
  field_sources?: Record<string, string>;
  image_path: string | null;
  consumed_at: string | null;
  is_consumed: boolean;
  days_remaining: number;
  freshness_days_remaining?: number | null;
  freshness_due?: boolean;
  expiry_status: ExpiryStatus;
  expiry_label: string;
  badge_color: "green" | "amber" | "red" | "blue" | "slate";
  created_at: string | null;
  updated_at: string | null;
}

export interface UserPantryStaple {
  id: number;
  user_id: number;
  name: string;
  is_available: boolean;
  created_at: string | null;
}

export interface AlertsResponse {
  alerts: FoodItem[];
  expired: FoodItem[];
  expiring_soon: FoodItem[];
  counts: {
    expired: number;
    expiring_soon: number;
    total_urgent: number;
  };
  threshold_days: number;
}

export interface DetailedIngredient {
  name: string;
  quantity: number;
  unit: string;
  group?: "required" | "staple" | "optional";
  in_pantry: boolean;
  expiring_soon: boolean;
  freshness_due?: boolean;
  from_staples?: boolean;
}

export interface DetailedStep {
  step_number: number;
  title: string;
  instruction: string;
  timer_seconds: number | null;
  timer_label: string | null;
}

export interface MatchedInventoryItem {
  id: number;
  name: string;
  quantity: number;
  unit: string;
  expiry_status: ExpiryStatus;
  expiry_label: string;
  ingredient_key: string;
}

export interface Recipe {
  id: string;
  name: string;
  description?: string;
  category?: string;
  prep_time: string;
  prep_minutes?: number;
  cook_time?: string;
  cook_minutes?: number;
  total_time?: string;
  difficulty: string;
  cuisine: string;
  servings: number;
  dietary_type?: "veg" | "egg" | "non_veg";
  high_protein?: boolean;
  protein_grams?: number;
  calories?: number;
  carbs_grams?: number;
  fat_grams?: number;
  fiber_grams?: number;
  nutrition_tags?: string[];
  image_url?: string;
  equipment?: string[];
  prep_requirements?: string[];
  cooking_tips?: string[];
  common_mistakes?: string[];
  serving_suggestions?: string[];
  emoji: string;
  color: string;
  ingredients: string[];
  detailed_ingredients?: DetailedIngredient[];
  steps: string[];
  detailed_steps?: DetailedStep[];
  matched_ingredients: string[];
  matched_inventory_items?: MatchedInventoryItem[];
  expiring_ingredients: string[];
  freshness_due_ingredients?: string[];
  freshness_due_count?: number;
  incomplete_ingredients?: boolean;
  missing_ingredients: string[];
  missing_count?: number;
  match_score: number;
  expiring_count: number;
  source?: string;
  source_url?: string | null;
  youtube_url?: string | null;
  is_ai_generated?: boolean;
  nutrition_verified?: boolean;
}

export interface SavedRecipe {
  id: number;
  recipe_id: string;
  source: string;
  recipe_name: string;
  image_url?: string | null;
  recipe_snapshot?: Recipe | null;
  created_at: string | null;
}

export interface CookingTimerState {
  id: string;
  label: string;
  duration_seconds: number;
  remaining_seconds: number;
  running: boolean;
  updated_at: number;
  target_end_ms?: number | null;
}

export interface CookingSession {
  id: number;
  recipe_id: string;
  recipe_name: string;
  recipe_snapshot?: Recipe | null;
  current_step: number;
  completed_steps: number[];
  checked_ingredients: string[];
  servings: number;
  timers_state: CookingTimerState[];
  status: "active" | "completed" | "abandoned";
  started_at: string | null;
  completed_at: string | null;
  updated_at: string | null;
}

export interface ShoppingListItem {
  id: number;
  name: string;
  quantity: number;
  unit: string;
  recipe_id: string | null;
  purchased: boolean;
  created_at: string | null;
}

export interface DonationRequest {
  id: number;
  donation_id: number;
  requester_id: number;
  requester_name: string;
  requester_image: string | null;
  message: string | null;
  status: "pending" | "accepted" | "declined" | "collected";
  created_at: string | null;
}

export interface Donation {
  id: number;
  user_id: number;
  donor_name: string;
  donor_image: string | null;
  food_item_id: number | null;
  food_name: string;
  category: string;
  quantity: number;
  unit: string;
  pickup_location: string;
  pickup_notes: string | null;
  availability_date: string;
  image_path: string | null;
  safety_confirmed: boolean;
  status: "available" | "reserved" | "collected" | "cancelled";
  requests_count: number;
  is_owner: boolean;
  user_has_requested: boolean;
  requests?: DonationRequest[];
  created_at: string | null;
}

export interface ActivityLog {
  id: number;
  action: string;
  item_name: string;
  category: string | null;
  quantity: number | null;
  details: string | null;
  created_at: string | null;
}

export interface StatsResponse {
  summary: {
    total_items_added: number;
    active_items: number;
    fresh_items: number;
    expiring_soon: number;
    expired_items: number;
    consumed_items: number;
    donated_items: number;
    collected_donations: number;
    waste_reduction_rate: number;
  };
  weekly_activity: {
    date: string;
    full_date: string;
    added: number;
    consumed: number;
    donated: number;
  }[];
  monthly_activity: {
    month: string;
    added: number;
    consumed: number;
    donated: number;
    expired: number;
  }[];
  consumed_vs_expired: {
    name: string;
    value: number;
    fill: string;
  }[];
  category_breakdown: {
    category: string;
    active: number;
    consumed: number;
    expired: number;
    total: number;
  }[];
  recent_activity: ActivityLog[];
}

export interface OcrParseResult {
  product_name: string;
  name_confidence?: "high" | "medium" | "low" | "none";
  mfg_date: string | null;
  expiry_date: string | null;
  date_type: DateType;
  candidate_dates?: string[];
  quantity: number | null;
  unit: string | null;
  confidence: "high" | "medium" | "low" | "none";
  needs_manual_expiry: boolean;
  message: string;
}

export interface BarcodeParseResult {
  raw_code: string;
  format: string;
  gtin: string | null;
  product_name: string | null;
  name_confidence?: "high" | "medium" | "low" | "none";
  brand: string | null;
  category: string | null;
  quantity: number | null;
  unit: string | null;
  mfg_date: string | null;
  expiry_date: string | null;
  date_type: DateType | null;
  has_expiry: boolean;
  message: string;
}

export interface ReceiptItem {
  id?: number;
  receipt_id?: number;
  name: string;
  brand?: string | null;
  barcode?: string | null;
  category: string;
  quantity: number;
  unit: string;
  unit_price: number;
  total_price: number;
  confidence: "high" | "medium" | "low";
  verified: boolean;
  status?: "pending" | "matched" | "added_to_inventory";
  matched_food_item_id?: number | null;
}

export interface Receipt {
  id?: number;
  store_name: string;
  store_address?: string | null;
  purchase_date: string;
  receipt_number?: string | null;
  subtotal?: number | null;
  discount: number;
  tax: number;
  total_amount: number;
  currency: string;
  payment_method?: string | null;
  image_path?: string | null;
  status?: "pending" | "reviewed" | "reconciled";
  has_total_mismatch: boolean;
  mismatch_note?: string | null;
  raw_text?: string;
  items_count?: number;
  items: ReceiptItem[];
  created_at?: string | null;
}

export interface ReceiptMatchCandidate {
  detection_id: string;
  matched_receipt_item: ReceiptItem | null;
  store_name: string | null;
  purchase_date: string | null;
  match_score: number;
}

export interface ExpensesResponse {
  period: string;
  range: { start: string; end: string };
  summary: {
    spent_this_month: number;
    spent_this_year: number;
    spent_in_period: number;
    shopping_trips: number;
    avg_per_trip: number;
    highest_spending_category: string;
  };
  budget: {
    monthly_budget: number;
    amount_spent: number;
    remaining_budget: number;
    percent_used: number;
    warning_level: "ok" | "approaching" | "exceeded";
  };
  waste_financials: {
    money_spent_groceries: number;
    money_consumed: number;
    money_lost_expired: number;
    money_donated: number;
  };
  weekly_trend: { date: string; amount: number }[];
  monthly_trend: { month: string; amount: number }[];
  category_expenses: { category: string; amount: number }[];
  store_expenses: { store: string; amount: number }[];
  recent_receipts: Receipt[];
  latest_purchases: (ReceiptItem & { store_name: string; purchase_date: string })[];
}
