"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChefHat,
  Clock,
  Dumbbell,
  Flame,
  Loader2,
  Send,
  ShoppingBag,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import type { Recipe } from "@/lib/types";

export default function RecipesPage() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Recipe | null>(null);

  const [dietary, setDietary] = useState<"all" | "veg" | "egg" | "non_veg">("all");
  const [proteinMax, setProteinMax] = useState(false);
  const [mode, setMode] = useState<"pantry" | "buy_extra">("pantry");
  const [filterExpiring, setFilterExpiring] = useState(false);

  // Recipe Assistant Bot
  const [askQuery, setAskQuery] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  const loadRecipes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.recipes.list({
        dietary,
        protein_max: proteinMax,
        mode,
      });
      setRecipes(res.recipes);
    } finally {
      setLoading(false);
    }
  }, [dietary, proteinMax, mode]);

  useEffect(() => {
    loadRecipes();
  }, [loadRecipes]);

  const handleAskChef = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!askQuery.trim() || asking) return;
    setAsking(true);
    setAskError(null);
    try {
      const res = await api.recipes.ask({
        query: askQuery.trim(),
        dietary,
        protein_max: proteinMax,
      });
      setSelected(res.recipe);
      setAskQuery("");
    } catch (err) {
      setAskError(err instanceof Error ? err.message : "Could not generate recipe.");
    } finally {
      setAsking(false);
    }
  };

  const visible = filterExpiring
    ? recipes.filter((r) => r.expiring_count > 0)
    : recipes;

  const dietBadge = (d?: string) => {
    if (d === "veg") return { label: "Veg", cls: "bg-emerald-100 text-emerald-800" };
    if (d === "egg") return { label: "Egg", cls: "bg-amber-100 text-amber-900" };
    if (d === "non_veg") return { label: "Non-Veg", cls: "bg-rose-100 text-rose-800" };
    return null;
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
              Smart Recipe Kitchen
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Cook with what you have, discover meals with a few extra items, or ask our Chef Assistant.
            </p>
          </div>

          <button
            onClick={() => setFilterExpiring((v) => !v)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold transition-colors ${
              filterExpiring
                ? "bg-amber-500 text-white"
                : "bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-100"
            }`}
          >
            <Sparkles className="w-4 h-4" />
            {filterExpiring ? "Showing Expiring Matches Only" : "Prioritise Expiring Items"}
          </button>
        </div>

        {/* Ask Recipe Assistant */}
        <form
          onSubmit={handleAskChef}
          className="rounded-3xl bg-gradient-to-r from-emerald-50 to-amber-50 dark:from-emerald-950/60 dark:to-amber-950/30 border border-emerald-200 dark:border-emerald-800 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <ChefHat className="w-5 h-5 text-emerald-700 dark:text-emerald-300" />
            <h2 className="font-display text-base font-bold">
              Ask FoodLoop Chef — Tell us what you want to cook
            </h2>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={askQuery}
              onChange={(e) => setAskQuery(e.target.value)}
              placeholder="e.g., High protein egg bhurji, Paneer tikka wrap, Chicken rice bowl..."
              className="flex-1 px-4 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] text-sm"
            />
            <button
              type="submit"
              disabled={asking || !askQuery.trim()}
              className="px-6 py-3 rounded-2xl bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 dark:bg-emerald-500 dark:text-emerald-950"
            >
              {asking ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {asking ? "Cooking up recipe..." : "Get Recipe"}
            </button>
          </div>
          {askError && (
            <p className="text-xs text-red-600 font-semibold">{askError}</p>
          )}
        </form>

        {/* Dietary, Protein Max & Pantry vs Buy-Extra Controls */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "all", label: "All" },
              { id: "veg", label: "Veg" },
              { id: "egg", label: "Egg" },
              { id: "non_veg", label: "Non-Veg" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setDietary(tab.id as typeof dietary)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold transition-colors ${
                  dietary === tab.id
                    ? "bg-emerald-900 text-white dark:bg-emerald-500 dark:text-emerald-950"
                    : "bg-[var(--bg-mint)]/60 text-[var(--text-muted)]"
                }`}
              >
                {tab.label}
              </button>
            ))}

            <button
              onClick={() => setProteinMax((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-colors ${
                proteinMax
                  ? "bg-indigo-600 text-white"
                  : "bg-indigo-50 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"
              }`}
            >
              <Dumbbell className="w-3.5 h-3.5" />
              Protein Max
            </button>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setMode("pantry")}
              className={`px-3.5 py-2 rounded-2xl text-xs font-bold border ${
                mode === "pantry"
                  ? "bg-emerald-900 text-white border-emerald-900"
                  : "bg-[var(--bg-cream)] border-[var(--border-soft)] text-[var(--text-muted)]"
              }`}
            >
              From My Pantry
            </button>
            <button
              onClick={() => setMode("buy_extra")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold border ${
                mode === "buy_extra"
                  ? "bg-emerald-900 text-white border-emerald-900"
                  : "bg-[var(--bg-cream)] border-[var(--border-soft)] text-[var(--text-muted)]"
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Buy Few Extra Items
            </button>
          </div>
        </div>

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-72 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] animate-pulse"
              />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-10 text-center">
            <ChefHat className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
            <p className="font-display text-xl font-bold">No matching recipes</p>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Try switching filters or ask our Chef Assistant above!
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visible.map((recipe) => {
              const db = dietBadge(recipe.dietary_type);
              return (
                <div
                  key={recipe.id}
                  onClick={() => setSelected(recipe)}
                  className="cursor-pointer rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] overflow-hidden shadow-xs hover:shadow-lg hover:-translate-y-1 transition-all flex flex-col"
                >
                  <div
                    className={`h-32 bg-gradient-to-br ${recipe.color} dark:opacity-90 p-5 flex items-center justify-between`}
                  >
                    <span className="text-6xl drop-shadow-xs">{recipe.emoji}</span>
                    <div className="text-right space-y-1">
                      <span className="inline-block px-3 py-1 rounded-full bg-white/90 text-emerald-950 text-xs font-extrabold shadow-xs">
                        {recipe.match_score}% Match
                      </span>
                      {recipe.expiring_count > 0 && (
                        <div className="block">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-bold">
                            Uses {recipe.expiring_count} Expiring
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)] mb-1.5">
                        {db && (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${db.cls}`}>
                            {db.label}
                          </span>
                        )}
                        {recipe.protein_grams && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                            {recipe.protein_grams}g protein
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {recipe.prep_time}
                        </span>
                        <span className="flex items-center gap-1">
                          <Flame className="w-3 h-3" /> {recipe.difficulty}
                        </span>
                      </div>
                      <h2 className="font-display text-xl font-bold">{recipe.name}</h2>
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {recipe.expiring_ingredients.map((ing) => (
                          <span
                            key={`exp-${ing}`}
                            className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300"
                          >
                            ⚡ {ing}
                          </span>
                        ))}
                        {recipe.matched_ingredients
                          .filter((i) => !recipe.expiring_ingredients.includes(i))
                          .slice(0, 3)
                          .map((ing) => (
                            <span
                              key={`mat-${ing}`}
                              className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800"
                            >
                              ✓ {ing}
                            </span>
                          ))}
                      </div>
                      {recipe.missing_ingredients.length > 0 && (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Buy extra: {recipe.missing_ingredients.slice(0, 4).join(", ")}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recipe Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-xl bg-[var(--bg-card)] rounded-t-3xl sm:rounded-3xl border border-[var(--border-soft)] shadow-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="text-4xl">{selected.emoji}</span>
                <div>
                  <h2 className="font-display text-2xl font-bold">{selected.name}</h2>
                  <p className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-3 mt-0.5">
                    <span>{selected.prep_time}</span>
                    <span>{selected.difficulty}</span>
                    {selected.protein_grams && (
                      <span className="font-bold text-indigo-700 dark:text-indigo-300">
                        {selected.protein_grams}g protein/serving
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {selected.servings} servings
                    </span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelected(null)}
                aria-label="Close recipe"
                className="p-2 rounded-full hover:bg-[var(--bg-mint)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h3 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Ingredients
              </h3>
              <div className="flex flex-wrap gap-2">
                {selected.ingredients.map((ing) => {
                  const isExp = selected.expiring_ingredients?.includes(ing);
                  const isMat = selected.matched_ingredients?.includes(ing);
                  return (
                    <span
                      key={ing}
                      className={`px-3 py-1 rounded-full text-xs font-bold capitalize ${
                        isExp
                          ? "bg-amber-100 text-amber-900 border border-amber-300"
                          : isMat
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-gray-100 dark:bg-gray-800 text-[var(--text-muted)]"
                      }`}
                    >
                      {isExp ? "⚡ " : isMat ? "✓ " : "+ Buy "}
                      {ing}
                    </span>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Cooking Instructions
              </h3>
              <ol className="space-y-2.5 list-decimal list-inside text-sm leading-relaxed">
                {selected.steps.map((step, idx) => (
                  <li key={idx} className="p-3 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)]">
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
