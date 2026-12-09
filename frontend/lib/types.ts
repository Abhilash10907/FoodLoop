export type ExpiryStatus = "fresh" | "expiring_soon" | "expired";
export type DateType = "Expiry" | "Use By" | "Best Before";

export const FOOD_CATEGORIES = [
  "Dairy",
  "Vegetables",
  "Fruits",
  "Grains",
  "Snacks",
  "Beverages",
  "Meat and Seafood",
  "Medicine",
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
  "strip",
  "tablets",
  "tube",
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
  category: string;
  quantity: number;
  unit: string;
  purchase_date: string;
  expiry_date: string;
  date_type: DateType;
  barcode: string | null;
  image_path: string | null;
  consumed_at: string | null;
  is_consumed: boolean;
  days_remaining: number;
  expiry_status: ExpiryStatus;
  expiry_label: string;
  badge_color: "green" | "amber" | "red";
  created_at: string | null;
  updated_at: string | null;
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

export interface Recipe {
  id: string;
  name: string;
  prep_time: string;
  difficulty: string;
  cuisine: string;
  servings: number;
  emoji: string;
  color: string;
  ingredients: string[];
  steps: string[];
  matched_ingredients: string[];
  expiring_ingredients: string[];
  missing_ingredients: string[];
  match_score: number;
  expiring_count: number;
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
  mfg_date: string | null;
  expiry_date: string | null;
  date_type: DateType;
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
  category: string | null;
  quantity: number | null;
  unit: string | null;
  expiry_date: string | null;
  date_type: DateType | null;
  has_expiry: boolean;
  message: string;
}
