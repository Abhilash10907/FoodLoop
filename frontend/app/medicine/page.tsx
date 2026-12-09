"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Check,
  Edit3,
  Pill,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ExpiryBadge } from "@/components/ExpiryBadge";
import { FoodItemModal } from "@/components/FoodItemModal";
import { api } from "@/lib/api";
import type { FoodItem } from "@/lib/types";

export default function MedicinePage() {
  const [items, setItems] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FoodItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMedicines = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.items.list({
        search,
        category: "Medicine",
        status: statusFilter,
        sort: "expiry_asc",
        include_consumed: statusFilter === "consumed",
      });
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load medicine cabinet."
      );
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    if (!search) {
      loadMedicines();
      return;
    }
    const t = setTimeout(loadMedicines, 150);
    return () => clearTimeout(t);
  }, [loadMedicines, search]);

  const handleMarkUsed = async (item: FoodItem) => {
    await api.items.update(item.id, { mark_consumed: true });
    loadMedicines();
  };

  const handleDelete = async (item: FoodItem) => {
    await api.items.remove(item.id);
    loadMedicines();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white flex items-center gap-2.5">
              <Pill className="w-7 h-7 text-emerald-600" />
              Medicine Cabinet
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Track expiry dates for tablets, syrups, ointments, and first-aid supplies separately from food.
            </p>
          </div>
          <div className="flex gap-2.5">
            <Link
              href="/scan"
              className="inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-100 font-bold text-sm"
            >
              <Camera className="w-4 h-4" />
              Scan Label
            </Link>
            <button
              onClick={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm shadow-sm dark:bg-emerald-500 dark:text-emerald-950"
            >
              <Plus className="w-4 h-4" />
              Add Medicine
            </button>
          </div>
        </div>

        {/* Safety Banner */}
        <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 p-3.5 flex items-start gap-3 text-xs text-sky-900 dark:text-sky-200">
          <ShieldAlert className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
          <p>
            <strong>Medical Safety:</strong> Medicines are tracked separately from food—they are excluded from recipe suggestions and community food donations. Never use expired medication; dispose of expired medicines safely.
          </p>
        </div>

        {/* Search & Filter */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 flex flex-col sm:flex-row gap-3 shadow-xs">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tablets, syrups, vitamins..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter medicines by status"
            className="px-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm font-medium"
          >
            <option value="all">All Active</option>
            <option value="fresh">Safe / Fresh</option>
            <option value="expiring_soon">Expiring Soon</option>
            <option value="expired">Expired</option>
            <option value="consumed">Finished / Used</option>
          </select>
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-40 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] animate-pulse"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-10 text-center">
            <Pill className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
            <p className="font-display text-xl font-bold">
              No medicines tracked yet
            </p>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Click &ldquo;Add Medicine&rdquo; or &ldquo;Scan Label&rdquo; to track tablets, syrups, and first-aid items.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-900 mb-2">
                        Medicine
                      </span>
                      <h3 className="font-display text-lg font-bold">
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
                        Finished
                      </span>
                    )}
                  </div>
                  <div className="mt-3 text-xs text-[var(--text-muted)] space-y-1">
                    <p>
                      Quantity:{" "}
                      <span className="font-semibold text-[var(--text-primary)]">
                        {item.quantity} {item.unit}
                      </span>
                    </p>
                    <p>
                      {item.date_type}:{" "}
                      <span className="font-semibold text-[var(--text-primary)]">
                        {item.expiry_date}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-soft)] flex items-center justify-between gap-2">
                  {!item.is_consumed && (
                    <button
                      onClick={() => handleMarkUsed(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-xs font-bold"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Finished
                    </button>
                  )}
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      onClick={() => {
                        setEditingItem(item);
                        setModalOpen(true);
                      }}
                      aria-label="Edit medicine"
                      className="p-2 rounded-xl bg-[var(--bg-mint)]/60 hover:bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-200"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(item)}
                      aria-label="Delete medicine"
                      className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600"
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
        defaultCategory="Medicine"
        onClose={() => setModalOpen(false)}
        onSaved={loadMedicines}
      />
    </AppShell>
  );
}
