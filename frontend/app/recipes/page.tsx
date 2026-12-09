"use client";

import { useEffect, useState } from "react";
import { ChefHat, Clock, Flame, Sparkles, Users, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import type { Recipe } from "@/lib/types";

export default function RecipesPage() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Recipe | null>(null);
  const [filterExpiring, setFilterExpiring] = useState(false);

  useEffect(() => {
    api.recipes
      .list()
      .then((res) => setRecipes(res.recipes))
      .finally(() => setLoading(false));
  }, []);

  const visible = filterExpiring
    ? recipes.filter((r) => r.expiring_count > 0)
    : recipes;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
              Smart Recipe Recommendations
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Matched to your pantry inventory, prioritising ingredients expiring soon.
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
            <p className="font-display text-xl font-bold">No expiring-item matches yet</p>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Turn off the filter to browse all starter recipes!
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visible.map((recipe) => (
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
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-1">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {recipe.cuisine}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> {recipe.prep_time}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5" /> {recipe.difficulty}
                      </span>
                    </div>
                    <h2 className="font-display text-xl font-bold">{recipe.name}</h2>
                  </div>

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
                      .slice(0, 4)
                      .map((ing) => (
                        <span
                          key={`mat-${ing}`}
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800"
                        >
                          ✓ {ing}
                        </span>
                      ))}
                  </div>
                </div>
              </div>
            ))}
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
                  <p className="text-xs text-[var(--text-muted)] flex items-center gap-3 mt-0.5">
                    <span>{selected.prep_time}</span>
                    <span>{selected.difficulty}</span>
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
                  const isExp = selected.expiring_ingredients.includes(ing);
                  const isMat = selected.matched_ingredients.includes(ing);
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
                      {isExp ? "⚡ " : isMat ? "✓ " : ""}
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
