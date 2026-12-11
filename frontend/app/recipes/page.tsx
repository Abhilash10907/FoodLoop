"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Camera,
  Check,
  ChefHat,
  Clock,
  Flame,
  Heart,
  History,
  Loader2,
  MessageCircle,
  Play,
  Search,
  Send,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import type { CookingSession, Recipe, ShoppingListItem } from "@/lib/types";

interface DraftFilters {
  categories: string[];
  dietary: "all" | "veg" | "egg" | "non_veg";
  nutrition: string[];
  mode: "pantry" | "exact_pantry" | "buy_extra";
  maxPrepMinutes: number | undefined;
  difficulties: string[];
  prioritiseExpiring: boolean;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  imagePreview?: string;
}

const MEAL_CATEGORIES = ["Breakfast", "Lunch", "Dinner", "Snacks", "Desserts"];
const NUTRITION_OPTIONS = [
  { id: "high_protein", label: "High Protein" },
  { id: "low_calorie", label: "Low Calorie" },
  { id: "high_fiber", label: "High Fibre" },
  { id: "low_carb", label: "Low Carb" },
];
const PREP_TIME_OPTIONS = [
  { label: "Under 10 mins", value: 10 },
  { label: "Under 15 mins", value: 15 },
  { label: "Under 30 mins", value: 30 },
  { label: "Under 45 mins", value: 45 },
  { label: "Under 60 mins", value: 60 },
];
const DIFFICULTY_OPTIONS = ["Easy", "Medium", "Hard"];

const DEFAULT_FILTERS: DraftFilters = {
  categories: [],
  dietary: "all",
  nutrition: [],
  mode: "pantry",
  maxPrepMinutes: undefined,
  difficulties: [],
  prioritiseExpiring: false,
};

export default function RecipesPage() {
  const router = useRouter();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [closestAlternatives, setClosestAlternatives] = useState<Recipe[]>([]);
  const [limitedNote, setLimitedNote] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(3);

  const [activeSession, setActiveSession] = useState<CookingSession | null>(null);
  const [history, setHistory] = useState<CookingSession[]>([]);
  const [shoppingList, setShoppingList] = useState<ShoppingListItem[]>([]);

  // Single intelligent search bar
  const [search, setSearch] = useState("");
  const [generatingCustom, setGeneratingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  // Applied filters & Filter Drawer state
  const [appliedFilters, setAppliedFilters] = useState<DraftFilters>(DEFAULT_FILTERS);
  const [draftFilters, setDraftFilters] = useState<DraftFilters>(DEFAULT_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);

  // Floating bottom-right recipe chatbot
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatImageFile, setChatImageFile] = useState<File | null>(null);
  const [chatImagePreview, setChatImagePreview] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi! Ask me for ingredient substitutions, quick dinner ideas, or upload a photo of an ingredient and I will help you cook.",
    },
  ]);
  const chatFileRef = useRef<HTMLInputElement | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const [sessRes, savedRes] = await Promise.all([
        api.recipes.getSessions(),
        api.recipes.savedList().catch(() => ({ saved: [] })),
      ]);
      setActiveSession(sessRes.active_session);
      setHistory(sessRes.history);
      setShoppingList(sessRes.shopping_list);
      setSavedIds(new Set(savedRes.saved.map((s) => s.recipe_id)));
    } catch {
      // ignore if offline
    }
  }, []);

  const loadRecipes = useCallback(async () => {
    setLoading(true);
    setCustomError(null);
    try {
      const res = await api.recipes.list({
        dietary: appliedFilters.dietary,
        mode: appliedFilters.mode,
        search,
        categories: appliedFilters.categories,
        difficulties: appliedFilters.difficulties,
        nutrition: appliedFilters.nutrition,
        max_prep_minutes: appliedFilters.maxPrepMinutes,
      });
      setRecipes(res.recipes);
      setClosestAlternatives(res.closest_alternatives || []);
      setLimitedNote(res.limited_results_note || null);
      setVisibleCount(3);
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, search]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    const t = setTimeout(loadRecipes, search ? 220 : 0);
    return () => clearTimeout(t);
  }, [loadRecipes, search]);

  const handleQuickDietChange = (nextDiet: "all" | "veg" | "egg" | "non_veg") => {
    setAppliedFilters((prev) => ({ ...prev, dietary: nextDiet }));
    setDraftFilters((prev) => ({ ...prev, dietary: nextDiet }));
  };

  const openFilterDrawer = () => {
    setDraftFilters(appliedFilters);
    setFilterOpen(true);
  };

  const handleApplyFilters = () => {
    setAppliedFilters(draftFilters);
    setFilterOpen(false);
  };

  const handleClearFilters = () => {
    setDraftFilters(DEFAULT_FILTERS);
    setAppliedFilters(DEFAULT_FILTERS);
    setFilterOpen(false);
  };

  const toggleArrayValue = (list: string[], value: string) =>
    list.includes(value) ? list.filter((x) => x !== value) : [...list, value];

  const activeFilterCount =
    appliedFilters.categories.length +
    appliedFilters.nutrition.length +
    appliedFilters.difficulties.length +
    (appliedFilters.maxPrepMinutes ? 1 : 0) +
    (appliedFilters.mode !== "pantry" ? 1 : 0) +
    (appliedFilters.prioritiseExpiring ? 1 : 0);

  const handleToggleFavorite = async (e: React.MouseEvent, recipe: Recipe) => {
    e.preventDefault();
    e.stopPropagation();
    const isSaved = savedIds.has(recipe.id);
    if (isSaved) {
      await api.recipes.removeFavorite(recipe.id);
      setSavedIds((prev) => {
        const next = new Set(prev);
        next.delete(recipe.id);
        return next;
      });
    } else {
      await api.recipes.saveFavorite({
        recipe_id: recipe.id,
        recipe_name: recipe.name,
        source: recipe.source,
        image_url: recipe.image_url,
        recipe_snapshot: recipe,
      });
      setSavedIds((prev) => new Set(prev).add(recipe.id));
    }
  };

  const handleGenerateCustomRecipe = async () => {
    if (!search.trim() || generatingCustom) return;
    setGeneratingCustom(true);
    setCustomError(null);
    try {
      const res = await api.recipes.ask({
        query: search.trim(),
        dietary: appliedFilters.dietary,
        protein_max: appliedFilters.nutrition.includes("high_protein"),
      });
      const r = res.recipe;
      if (typeof window !== "undefined") {
        sessionStorage.setItem(`foodloop_custom_recipe_${r.id}`, JSON.stringify(r));
      }
      router.push(`/recipes/${r.id}/cook`);
    } catch (err) {
      setCustomError(
        err instanceof Error
          ? err.message
          : "AI recipe generation is currently unavailable. Try another search."
      );
    } finally {
      setGeneratingCustom(false);
    }
  };

  const handleAbandonSession = async () => {
    if (!activeSession) return;
    await api.recipes.updateSession(activeSession.id, { status: "abandoned" });
    if (typeof window !== "undefined") {
      localStorage.removeItem(`foodloop_cook_${activeSession.recipe_id}`);
    }
    setActiveSession(null);
  };

  const handleToggleShopping = async (item: ShoppingListItem) => {
    await api.recipes.toggleShoppingItem(item.id, !item.purchased);
    loadSessions();
  };

  const handleDeleteShopping = async (id: number) => {
    await api.recipes.deleteShoppingItem(id);
    loadSessions();
  };

  const handleChatImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setChatImageFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setChatImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSendChat = async () => {
    if ((!chatInput.trim() && !chatImageFile) || chatSending) return;
    const msgText = chatInput.trim() || "Please inspect this cooking photo.";
    setChatMessages((prev) => [
      ...prev,
      {
        id: `u_${Date.now()}`,
        role: "user",
        text: msgText,
        imagePreview: chatImagePreview || undefined,
      },
    ]);
    const pendingFile = chatImageFile;
    setChatInput("");
    setChatImageFile(null);
    setChatImagePreview(null);
    setChatSending(true);
    try {
      const res = await api.recipes.chat({
        message: msgText,
        image: pendingFile,
      });
      setChatMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: "assistant", text: res.reply },
      ]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "assistant",
          text: err instanceof Error ? err.message : "Could not reach cooking assistant.",
        },
      ]);
    } finally {
      setChatSending(false);
    }
  };

  const filteredRecipes = appliedFilters.prioritiseExpiring
    ? recipes.filter((r) => r.expiring_count > 0)
    : recipes;

  const displayedRecipes = filteredRecipes.slice(0, visibleCount);
  const hasMore = visibleCount < filteredRecipes.length;

  const dietBadge = (d?: string) => {
    if (d === "veg") return { label: "Veg", cls: "bg-emerald-100 text-emerald-900" };
    if (d === "egg") return { label: "Egg", cls: "bg-amber-100 text-amber-900" };
    if (d === "non_veg") return { label: "Non-Veg", cls: "bg-rose-100 text-rose-900" };
    return null;
  };

  const renderRecipeCard = (recipe: Recipe) => {
    const db = dietBadge(recipe.dietary_type);
    return (
      <Link
        key={recipe.id}
        href={`/recipes/${recipe.id}/cook`}
        className="group flex flex-col overflow-hidden rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-xs transition-all duration-200 hover:-translate-y-1 hover:shadow-xl"
      >
        <div className="relative h-48 w-full overflow-hidden bg-emerald-50">
          <img
            src={recipe.image_url || "/recipe-fallback.svg"}
            alt={recipe.name}
            loading="lazy"
            onError={(e) => {
              e.currentTarget.src = "/recipe-fallback.svg";
            }}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3">
            {db ? (
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm ${db.cls}`}>
                {db.label}
              </span>
            ) : (
              <span />
            )}
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-extrabold text-emerald-950 shadow-sm">
                  {recipe.match_score}% Match
                </span>
                <button
                  type="button"
                  onClick={(e) => handleToggleFavorite(e, recipe)}
                  aria-label={savedIds.has(recipe.id) ? "Remove from favourites" : "Save recipe"}
                  className="rounded-full bg-white/95 p-1.5 text-rose-600 shadow-sm transition hover:scale-110"
                >
                  <Heart
                    className={`h-4 w-4 ${savedIds.has(recipe.id) ? "fill-rose-500" : ""}`}
                  />
                </button>
              </div>
              {recipe.expiring_count > 0 && (
                <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
                  Uses {recipe.expiring_count} Expiring
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between space-y-4 p-5">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1 font-medium">
                <Clock className="h-3.5 w-3.5 text-emerald-700" />
                {recipe.prep_time}
              </span>
              <span className="inline-flex items-center gap-1 font-medium">
                <Flame className="h-3.5 w-3.5 text-amber-600" />
                {recipe.difficulty}
              </span>
              {recipe.nutrition_verified !== false && recipe.protein_grams != null && (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                  {recipe.protein_grams}g protein
                </span>
              )}
              {recipe.nutrition_verified !== false && recipe.calories != null && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  {recipe.calories} kcal
                </span>
              )}
              {recipe.is_ai_generated && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  AI-generated recipe
                </span>
              )}
            </div>

            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {recipe.name}
            </h2>
            {recipe.description && (
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                {recipe.description}
              </p>
            )}
          </div>

          <div className="space-y-3">
            {(recipe.expiring_ingredients.length > 0 || recipe.matched_ingredients.length > 0) && (
              <div className="flex flex-wrap gap-1.5">
                {recipe.expiring_ingredients.slice(0, 2).map((ing) => (
                  <span
                    key={`exp-${ing}`}
                    className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900"
                  >
                    Expiring: {ing}
                  </span>
                ))}
                {recipe.matched_ingredients
                  .filter((i) => !recipe.expiring_ingredients.includes(i))
                  .slice(0, 2)
                  .map((ing) => (
                    <span
                      key={`mat-${ing}`}
                      className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800"
                    >
                      In Pantry: {ing}
                    </span>
                  ))}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-bold text-emerald-800">
              <span className="text-[11px] font-semibold text-slate-500">
                {recipe.cuisine} • {recipe.source || "FoodLoop Kitchen"}
              </span>
              <span className="inline-flex items-center gap-1 transition-transform group-hover:translate-x-0.5">
                View Recipe
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </div>
        </div>
      </Link>
    );
  };

  return (
    <AppShell>
      <div className="space-y-6 pb-20">
        {/* Header */}
        <div>
          <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
            Discover Recipes
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Search naturally by ingredients, cravings, time, or nutrition—prioritising what is in your kitchen.
          </p>
        </div>

        {/* Resume Unfinished Cooking Session Banner */}
        {activeSession && (
          <div className="flex flex-col justify-between gap-4 rounded-3xl bg-gradient-to-r from-emerald-900 to-emerald-700 p-5 text-white shadow-lg sm:flex-row sm:items-center">
            <div>
              <span className="mb-1.5 inline-block rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-emerald-950">
                Unfinished Cooking Session
              </span>
              <h2 className="font-display text-xl font-bold">{activeSession.recipe_name}</h2>
              <p className="mt-0.5 text-xs text-emerald-100">
                On Step {activeSession.current_step + 1} • {activeSession.servings} servings
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <Link
                href={`/recipes/${activeSession.recipe_id}/cook?mode=cooking`}
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-emerald-950 transition-colors hover:bg-emerald-50"
              >
                <Play className="h-4 w-4" />
                Resume Cooking
              </Link>
              <button
                type="button"
                onClick={handleAbandonSession}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-white/25"
              >
                <XCircle className="h-4 w-4" />
                Abandon
              </button>
            </div>
          </div>
        )}

        {/* Single Intelligent Search Bar */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-emerald-700" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder='Try "High protein breakfast", "Something under 15 minutes", or "What can I cook with tomatoes and onions?"'
            className="w-full rounded-2xl border border-emerald-200 bg-white py-3.5 pl-12 pr-10 text-sm shadow-xs outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200 dark:bg-[var(--bg-card)]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Clean Top Filter Bar: LEFT = Filters button, RIGHT = Veg / Non-Veg controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={openFilterDrawer}
            className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-4 py-2 text-sm font-bold text-emerald-900 shadow-xs transition hover:bg-emerald-50"
          >
            <SlidersHorizontal className="h-4 w-4 text-emerald-700" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-emerald-700 px-1.5 text-[11px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Right: Veg / Non-Veg Selection Controls */}
          <div className="flex items-center gap-1 rounded-full border border-emerald-200 bg-white p-1 shadow-xs">
            {[
              { id: "all", label: "All" },
              { id: "veg", label: "Veg" },
              { id: "egg", label: "Egg" },
              { id: "non_veg", label: "Non-Veg" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleQuickDietChange(opt.id as DraftFilters["dietary"])}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  appliedFilters.dietary === opt.id
                    ? "bg-emerald-800 text-white shadow-xs"
                    : "text-slate-600 hover:bg-emerald-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Active Filter Pills Summary (shown only when filters are active) */}
        {activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {appliedFilters.categories.map((c) => (
              <span
                key={c}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900"
              >
                {c}
              </span>
            ))}
            {appliedFilters.nutrition.map((n) => (
              <span
                key={n}
                className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-900"
              >
                {NUTRITION_OPTIONS.find((x) => x.id === n)?.label || n}
              </span>
            ))}
            {appliedFilters.maxPrepMinutes && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
                Under {appliedFilters.maxPrepMinutes} mins
              </span>
            )}
            {appliedFilters.difficulties.map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-800"
              >
                {d}
              </span>
            ))}
            {appliedFilters.mode !== "pantry" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
                {appliedFilters.mode === "exact_pantry" ? "100% My Inventory" : "Buy Few Extra"}
              </span>
            )}
            {appliedFilters.prioritiseExpiring && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
                Expiring Only
              </span>
            )}
            <button
              type="button"
              onClick={handleClearFilters}
              className="text-xs font-bold text-rose-600 hover:underline"
            >
              Clear All
            </button>
          </div>
        )}

        {/* Recipe Results Grid */}
        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-80 animate-pulse rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)]"
              />
            ))}
          </div>
        ) : filteredRecipes.length === 0 ? (
          <div className="space-y-6">
            <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-8 text-center">
              <ChefHat className="mx-auto mb-3 h-10 w-10 text-emerald-600" />
              <h2 className="font-display text-xl font-bold">No exact matching recipes found</h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-muted)]">
                Try relaxing a filter or let FoodLoop Chef create a custom recipe for &ldquo;{search || "your pantry"}&rdquo;.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="rounded-full border border-emerald-300 px-5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
                  >
                    Clear Filters
                  </button>
                )}
                {search.trim() && (
                  <button
                    type="button"
                    onClick={handleGenerateCustomRecipe}
                    disabled={generatingCustom}
                    className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {generatingCustom ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Create Custom Recipe with AI Chef
                  </button>
                )}
              </div>
              {customError && (
                <p className="mt-3 text-xs font-semibold text-rose-600">{customError}</p>
              )}
            </div>

            {closestAlternatives.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Closest Alternatives
                </h3>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {closestAlternatives.map(renderRecipeCard)}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {limitedNote && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                {limitedNote}
              </div>
            )}
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {displayedRecipes.map(renderRecipeCard)}
            </div>

            {hasMore && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 3)}
                  className="rounded-full border border-emerald-300 bg-white px-6 py-2.5 text-sm font-bold text-emerald-900 shadow-xs transition hover:bg-emerald-50"
                >
                  Show More ({filteredRecipes.length - visibleCount} remaining)
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredRecipes.length)}
                  className="rounded-full bg-emerald-800 px-6 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-900"
                >
                  View All Results ({filteredRecipes.length})
                </button>
              </div>
            )}
          </div>
        )}

        {/* Shopping List & Cooking History */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3 rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs">
            <h2 className="font-display flex items-center gap-2 text-lg font-bold">
              <ShoppingCart className="h-5 w-5 text-emerald-600" />
              Shopping List ({shoppingList.filter((s) => !s.purchased).length} to buy)
            </h2>
            {shoppingList.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Open any recipe and click &ldquo;Add Missing to Shopping List&rdquo; to track items you need to buy.
              </p>
            ) : (
              <div className="max-h-60 space-y-2 overflow-y-auto">
                {shoppingList.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] p-2.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleShopping(item)}
                      className="flex flex-1 items-center gap-2.5 text-left"
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                          item.purchased
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-emerald-400"
                        }`}
                      >
                        {item.purchased && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span
                        className={`font-semibold capitalize ${
                          item.purchased ? "line-through opacity-50" : ""
                        }`}
                      >
                        {item.name} ({item.quantity} {item.unit})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteShopping(item.id)}
                      aria-label="Remove shopping item"
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs">
            <h2 className="font-display flex items-center gap-2 text-lg font-bold">
              <History className="h-5 w-5 text-emerald-600" />
              Cooking History ({history.length})
            </h2>
            {history.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Completed dishes from Cooking Mode will appear here.
              </p>
            ) : (
              <div className="max-h-60 space-y-2 overflow-y-auto">
                {history.map((h) => (
                  <Link
                    key={h.id}
                    href={`/recipes/${h.recipe_id}/cook`}
                    className="flex items-center justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] p-3 text-xs hover:border-emerald-400"
                  >
                    <div>
                      <p className="text-sm font-bold">{h.recipe_name}</p>
                      <p className="text-[var(--text-muted)]">
                        {h.servings} servings • Completed{" "}
                        {h.completed_at ? h.completed_at.slice(0, 10) : ""}
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">
                      Cook Again
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Filter Drawer / Modal */}
      <AnimatePresence>
        {filterOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-xs sm:items-center sm:p-4">
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-5 w-5 text-emerald-700" />
                  <h2 className="font-display text-lg font-bold text-slate-900">Filter Recipes</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setFilterOpen(false)}
                  aria-label="Close filters"
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm">
                {/* Meal Category */}
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Meal Category
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftFilters((d) => ({ ...d, categories: [] }))}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                        draftFilters.categories.length === 0
                          ? "bg-emerald-800 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      All
                    </button>
                    {MEAL_CATEGORIES.map((cat) => {
                      const active = draftFilters.categories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() =>
                            setDraftFilters((d) => ({
                              ...d,
                              categories: toggleArrayValue(d.categories, cat),
                            }))
                          }
                          className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                            active
                              ? "bg-emerald-800 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Dietary Preferences */}
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Dietary Preferences
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: "all", label: "All Diets" },
                      { id: "veg", label: "Vegetarian" },
                      { id: "egg", label: "Egg" },
                      { id: "non_veg", label: "Non-Vegetarian" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setDraftFilters((d) => ({
                            ...d,
                            dietary: opt.id as DraftFilters["dietary"],
                          }))
                        }
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          draftFilters.dietary === opt.id
                            ? "bg-emerald-800 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Nutrition */}
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Nutrition
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {NUTRITION_OPTIONS.map((opt) => {
                      const active = draftFilters.nutrition.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setDraftFilters((d) => ({
                              ...d,
                              nutrition: toggleArrayValue(d.nutrition, opt.id),
                            }))
                          }
                          className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                            active
                              ? "bg-indigo-600 text-white"
                              : "bg-indigo-50 text-indigo-900 hover:bg-indigo-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Inventory Matching */}
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Inventory Matching
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: "pantry", label: "Pantry Matches" },
                      { id: "exact_pantry", label: "100% My Inventory Only" },
                      { id: "buy_extra", label: "Buy Few Extra Items" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setDraftFilters((d) => ({
                            ...d,
                            mode: m.id as DraftFilters["mode"],
                          }))
                        }
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          draftFilters.mode === m.id
                            ? "bg-emerald-800 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={draftFilters.prioritiseExpiring}
                      onChange={(e) =>
                        setDraftFilters((d) => ({ ...d, prioritiseExpiring: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-emerald-400 text-emerald-700"
                    />
                    Show recipes using expiring-soon items only
                  </label>
                </div>

                {/* Preparation Time */}
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Preparation Time
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftFilters((d) => ({ ...d, maxPrepMinutes: undefined }))}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                        draftFilters.maxPrepMinutes === undefined
                          ? "bg-emerald-800 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      Any Time
                    </button>
                    {PREP_TIME_OPTIONS.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => setDraftFilters((d) => ({ ...d, maxPrepMinutes: t.value }))}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          draftFilters.maxPrepMinutes === t.value
                            ? "bg-emerald-800 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Difficulty */}
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Difficulty
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {DIFFICULTY_OPTIONS.map((diff) => {
                      const active = draftFilters.difficulties.includes(diff);
                      return (
                        <button
                          key={diff}
                          type="button"
                          onClick={() =>
                            setDraftFilters((d) => ({
                              ...d,
                              difficulties: toggleArrayValue(d.difficulties, diff),
                            }))
                          }
                          className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                            active
                              ? "bg-emerald-800 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          {diff}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="rounded-full border border-slate-300 px-5 py-2.5 text-xs font-bold text-slate-700 hover:bg-white"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={handleApplyFilters}
                  className="rounded-full bg-emerald-800 px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-900"
                >
                  Apply Filters
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Bottom-Right Floating Recipe Chatbot */}
      <div className="fixed bottom-20 right-4 z-40 flex flex-col items-end lg:bottom-6 lg:right-6">
        <AnimatePresence>
          {chatOpen && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.95 }}
              className="mb-3 flex h-[420px] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between bg-emerald-800 px-4 py-3 text-white">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" />
                  <span className="text-sm font-bold">FoodLoop Recipe Assistant</span>
                </div>
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  aria-label="Close recipe assistant"
                  className="rounded-full p-1 hover:bg-emerald-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
                {chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${
                        msg.role === "user"
                          ? "bg-emerald-800 text-white"
                          : "bg-slate-100 text-slate-800"
                      }`}
                    >
                      {msg.imagePreview && (
                        <img
                          src={msg.imagePreview}
                          alt="Uploaded ingredient"
                          className="mb-2 max-h-28 rounded-xl object-cover"
                        />
                      )}
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                    </div>
                  </div>
                ))}
                {chatSending && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Thinking...
                  </div>
                )}
              </div>

              {chatImagePreview && (
                <div className="flex items-center justify-between border-t border-slate-100 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
                  <span>Photo attached</span>
                  <button
                    type="button"
                    onClick={() => {
                      setChatImageFile(null);
                      setChatImagePreview(null);
                    }}
                    className="font-bold text-rose-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 border-t border-slate-100 p-3">
                <input
                  ref={chatFileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleChatImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => chatFileRef.current?.click()}
                  title="Upload ingredient photo"
                  className="rounded-full bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100"
                >
                  <Camera className="h-4 w-4" />
                </button>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSendChat();
                  }}
                  placeholder="Ask about swaps or cooking doubts..."
                  className="flex-1 rounded-full border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={handleSendChat}
                  disabled={chatSending}
                  aria-label="Send message"
                  className="rounded-full bg-emerald-800 p-2 text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setChatOpen((o) => !o)}
          aria-label="Open FoodLoop Recipe Assistant"
          className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-800 text-white shadow-lg transition hover:scale-105 hover:bg-emerald-900"
        >
          <MessageCircle className="h-6 w-6" />
        </button>
      </div>
    </AppShell>
  );
}
