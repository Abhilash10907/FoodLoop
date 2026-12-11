"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Check,
  Edit3,
  HeartHandshake,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ExpiryBadge } from "@/components/ExpiryBadge";
import { FoodItemModal } from "@/components/FoodItemModal";
import { api } from "@/lib/api";
import { FOOD_CATEGORIES, type FoodItem, type UserPantryStaple } from "@/lib/types";

export default function InventoryPage() {
  const [items, setItems] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("expiry_asc");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FoodItem | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [staples, setStaples] = useState<UserPantryStaple[]>([]);
  const [suggestedStaples, setSuggestedStaples] = useState<string[]>([]);
  const [newStaple, setNewStaple] = useState("");
  const [staplesOpen, setStaplesOpen] = useState(false);

  const loadStaples = useCallback(async () => {
    try {
      const res = await api.items.staples();
      setStaples(res.staples);
      setSuggestedStaples(res.suggested_defaults);
    } catch {
      // ignore if offline
    }
  }, []);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.items.list({
        search,
        category,
        status: statusFilter,
        sort: sortBy,
        include_consumed: statusFilter === "consumed",
      });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load inventory.");
    } finally {
      setLoading(false);
    }
  }, [search, category, statusFilter, sortBy]);

  const handleLoadSamples = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      await api.items.seed();
      await loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sample items.");
    } finally {
      setSeeding(false);
    }
  };

  useEffect(() => {
    loadStaples();
  }, [loadStaples]);

  useEffect(() => {
    if (!search) {
      loadItems();
      return;
    }
    const t = setTimeout(loadItems, 200);
    return () => clearTimeout(t);
  }, [loadItems, search]);

  const handleMarkConsumed = async (item: FoodItem) => {
    try {
      await api.items.update(item.id, { mark_consumed: true });
      loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update item.");
    }
  };

  const handleConsumeOne = async (item: FoodItem) => {
    try {
      await api.items.update(item.id, { consumed_quantity: 1 });
      loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update item.");
    }
  };

  const handleDelete = async (item: FoodItem) => {
    try {
      await api.items.remove(item.id);
      loadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete item.");
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
              Smart Food Inventory
            </h1>
            <p className="text-sm text-[var(--text-muted)]">
              Track everything in your fridge & pantry, sorted by expiry.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={handleLoadSamples}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-sm disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              {seeding ? "Adding..." : "Load Sample Items"}
            </button>
            <Link
              href="/scan"
              className="inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-100 font-bold text-sm"
            >
              <Camera className="w-4 h-4" />
              Scan
            </Link>
            <button
              onClick={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm shadow-sm dark:bg-emerald-500 dark:text-emerald-950"
            >
              <Plus className="w-4 h-4" />
              Add Food
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search food items..."
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by expiry status"
              className="px-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm font-medium"
            >
              <option value="all">All Active Statuses</option>
              <option value="fresh">Fresh</option>
              <option value="expiring_soon">Expiring Soon</option>
              <option value="freshness_check_due">Freshness Check Due</option>
              <option value="no_printed_expiry">No Printed Expiry</option>
              <option value="expired">Expired</option>
              <option value="consumed">Consumed</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort items"
              className="px-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm font-medium"
            >
              <option value="expiry_asc">Nearest Expiry First</option>
              <option value="expiry_desc">Farthest Expiry First</option>
              <option value="newest">Recently Added</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {["All", ...FOOD_CATEGORIES].map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                  category === cat
                    ? "bg-emerald-900 text-white dark:bg-emerald-500 dark:text-emerald-950"
                    : "bg-[var(--bg-mint)]/60 text-[var(--text-muted)] hover:bg-[var(--bg-mint)]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* Household Pantry Staples Manager */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-emerald-950 dark:text-white">
                Household Pantry Staples ({staples.filter((s) => s.is_available).length} active)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Mark everyday staples (salt, oil, spices) you always keep on hand so recipes recognise them automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStaplesOpen((o) => !o)}
              className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              {staplesOpen ? "Hide" : "Manage Staples"}
            </button>
          </div>

          {staplesOpen && (
            <div className="space-y-3 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap gap-2">
                {suggestedStaples.map((name) => {
                  const found = staples.find(
                    (s) => s.name.toLowerCase() === name.toLowerCase()
                  );
                  const active = Boolean(found?.is_available);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={async () => {
                        if (found) {
                          await api.items.toggleStaple(found.id, !found.is_available);
                        } else {
                          await api.items.upsertStaple(name, true);
                        }
                        loadStaples();
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? "bg-emerald-700 text-white"
                          : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      {name}
                    </button>
                  );
                })}
                {staples
                  .filter(
                    (s) =>
                      !suggestedStaples.some(
                        (d) => d.toLowerCase() === s.name.toLowerCase()
                      )
                  )
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={async () => {
                        await api.items.toggleStaple(s.id, !s.is_available);
                        loadStaples();
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                        s.is_available
                          ? "bg-emerald-700 text-white"
                          : "border border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      {s.is_available && <Check className="h-3.5 w-3.5" />}
                      {s.name}
                    </button>
                  ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newStaple}
                  onChange={(e) => setNewStaple(e.target.value)}
                  placeholder="Add custom staple (e.g., Hing, Soy Sauce)..."
                  className="flex-1 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] px-3.5 py-2 text-xs outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newStaple.trim()) return;
                    await api.items.upsertStaple(newStaple.trim(), true);
                    setNewStaple("");
                    loadStaples();
                  }}
                  className="rounded-2xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
                >
                  + Add Staple
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Inventory List */}
        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-44 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] animate-pulse"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-10 text-center">
            <p className="font-display text-xl font-bold">No matching food items</p>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Try adjusting your filters or add a new item to your pantry.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-200 mb-2">
                        {item.category}
                      </span>
                      <h3 className="font-display text-lg font-bold leading-snug">
                        {item.name}
                      </h3>
                    </div>
                    {!item.is_consumed ? (
                      <ExpiryBadge
                        status={item.expiry_status}
                        label={item.expiry_label}
                      />
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-teal-100 text-teal-800">
                        Consumed
                      </span>
                    )}
                  </div>

                  <div className="mt-3 text-xs text-[var(--text-muted)] space-y-1">
                    <p>
                      Quantity:{" "}
                      <span className="font-semibold text-[var(--text-primary)]">
                        {item.quantity} {item.unit}
                      </span>
                      {item.purchase_price !== null && item.purchase_price !== undefined && (
                        <span className="ml-2 font-semibold text-emerald-700 dark:text-emerald-400">
                          • ₹{item.purchase_price.toFixed(2)}
                        </span>
                      )}
                    </p>
                    <p>
                      {item.date_type}:{" "}
                      <span className="font-semibold text-[var(--text-primary)]">
                        {item.expiry_date}
                      </span>{" "}
                      (Purchased {item.purchase_date})
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-soft)] flex items-center justify-between gap-2">
                  {!item.is_consumed && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleMarkConsumed(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-xs font-bold transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Consumed
                      </button>
                      {item.quantity > 1 && (
                        <button
                          onClick={() => handleConsumeOne(item)}
                          title="Use 1 unit (partial consumption)"
                          className="px-2.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold transition-colors"
                        >
                          -1
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 ml-auto">
                    {!item.is_consumed && item.expiry_status !== "expired" && (
                      <Link
                        href={`/donations?fromItem=${item.id}`}
                        title="Donate surplus item"
                        className="p-2 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 transition-colors"
                      >
                        <HeartHandshake className="w-4 h-4" />
                      </Link>
                    )}
                    <button
                      onClick={() => {
                        setEditingItem(item);
                        setModalOpen(true);
                      }}
                      title="Edit item"
                      aria-label="Edit item"
                      className="p-2 rounded-xl bg-[var(--bg-mint)]/60 hover:bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-200 transition-colors"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(item)}
                      title="Delete item"
                      aria-label="Delete item"
                      className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <FoodItemModal
        open={modalOpen}
        editingItem={editingItem}
        onClose={() => setModalOpen(false)}
        onSaved={loadItems}
      />
    </AppShell>
  );
}
