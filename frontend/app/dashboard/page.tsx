"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChefHat,
  Clock,
  HeartHandshake,
  Package,
  Plus,
  Sparkles,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AnimatedCounter } from "@/components/AnimatedCounter";
import { ExpiryBadge } from "@/components/ExpiryBadge";
import { FoodItemModal } from "@/components/FoodItemModal";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api";
import type { AlertsResponse, Donation, FoodItem, Recipe, StatsResponse } from "@/lib/types";

export default function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [alerts, setAlerts] = useState<AlertsResponse | null>(null);
  const [recentItems, setRecentItems] = useState<FoodItem[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [communityDonations, setCommunityDonations] = useState<Donation[]>([]);
  const [loading, setLoading] = useState(true);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [statsRes, alertsRes, itemsRes, recipesRes, feedRes] = await Promise.all([
        api.stats.get(),
        api.alerts.list(),
        api.items.list({ sort: "newest" }),
        api.recipes.list(),
        api.donations.communityFeed(),
      ]);
      setStats(statsRes);
      setAlerts(alertsRes);
      setRecentItems(itemsRes.items.slice(0, 5));
      setRecipes(recipesRes.recipes.slice(0, 3));
      setCommunityDonations(feedRes.latest_donations);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const s = stats?.summary;

  const STAT_CARDS = [
    {
      label: "Total Food Items",
      value: s?.active_items ?? 0,
      icon: Package,
      bg: "bg-emerald-50 dark:bg-emerald-950/50",
      iconColor: "text-emerald-700 dark:text-emerald-300",
    },
    {
      label: "Fresh Items",
      value: s?.fresh_items ?? 0,
      icon: Sparkles,
      bg: "bg-lime-50 dark:bg-lime-950/40",
      iconColor: "text-lime-700 dark:text-lime-300",
    },
    {
      label: "Expiring Soon",
      value: s?.expiring_soon ?? 0,
      icon: Clock,
      bg: "bg-amber-50 dark:bg-amber-950/40",
      iconColor: "text-amber-700 dark:text-amber-300",
    },
    {
      label: "Expired Items",
      value: s?.expired_items ?? 0,
      icon: XCircle,
      bg: "bg-red-50 dark:bg-red-950/40",
      iconColor: "text-red-700 dark:text-red-300",
    },
    {
      label: "Consumed",
      value: s?.consumed_items ?? 0,
      icon: CheckCircle2,
      bg: "bg-teal-50 dark:bg-teal-950/40",
      iconColor: "text-teal-700 dark:text-teal-300",
    },
    {
      label: "Donated",
      value: s?.donated_items ?? 0,
      icon: HeartHandshake,
      bg: "bg-sky-50 dark:bg-sky-950/40",
      iconColor: "text-sky-700 dark:text-sky-300",
    },
  ];

  return (
    <AppShell>
      <div className="space-y-8">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-emerald-950 dark:text-white">
              Hello, {user?.name.split(" ")[0]}!
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Here is what is happening in your FoodLoop kitchen today.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={async () => {
                if (seeding) return;
                setSeeding(true);
                try {
                  await api.items.seed();
                  await loadDashboard();
                } finally {
                  setSeeding(false);
                }
              }}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-sm transition-all disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              {seeding ? "Loading..." : "Load Sample Items"}
            </button>
            <button
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm shadow-sm transition-all dark:bg-emerald-500 dark:text-emerald-950"
            >
              <Plus className="w-4 h-4" />
              Add Food
            </button>
            <Link
              href="/livescan"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[var(--bg-mint)] hover:bg-emerald-200 text-emerald-900 dark:text-emerald-100 font-bold text-sm transition-all"
            >
              <Camera className="w-4 h-4" />
              LiveScan
            </Link>
            <Link
              href="/receipts"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-sky-100 hover:bg-sky-200 text-sky-900 font-bold text-sm transition-all"
            >
              Scan Receipt
            </Link>
          </div>
        </div>

        {/* Quick Action Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            onClick={() => setAddModalOpen(true)}
            className="flex items-center gap-3 p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all text-left"
          >
            <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display font-bold text-sm">Add Food</p>
              <p className="text-xs text-[var(--text-muted)]">Quick manual entry</p>
            </div>
          </button>

          <Link
            href="/scan"
            className="flex items-center gap-3 p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className="w-11 h-11 rounded-xl bg-lime-100 text-lime-800 flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display font-bold text-sm">Scan Food</p>
              <p className="text-xs text-[var(--text-muted)]">Label OCR & barcode</p>
            </div>
          </Link>

          <Link
            href="/recipes"
            className="flex items-center gap-3 p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <ChefHat className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display font-bold text-sm">View Recipes</p>
              <p className="text-xs text-[var(--text-muted)]">Cook expiring items</p>
            </div>
          </Link>

          <Link
            href="/donations"
            className="flex items-center gap-3 p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className="w-11 h-11 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center shrink-0">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display font-bold text-sm">Donate Food</p>
              <p className="text-xs text-[var(--text-muted)]">Share safe surplus</p>
            </div>
          </Link>
        </div>

        {/* Stat Cards */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {STAT_CARDS.map((card, i) => {
              const Icon = card.icon;
              return (
                <motion.div
                  key={card.label}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-xs"
                >
                  <div className={`w-10 h-10 rounded-2xl ${card.bg} ${card.iconColor} flex items-center justify-center mb-3`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <p className="font-display text-2xl font-bold">
                    <AnimatedCounter value={card.value} />
                  </p>
                  <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                    {card.label}
                  </p>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* Community Donations Banner */}
        {communityDonations.length > 0 && (
          <div className="rounded-3xl bg-gradient-to-r from-emerald-50 to-sky-50 dark:from-emerald-950/60 dark:to-sky-950/40 border border-emerald-200 dark:border-emerald-800 p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <HeartHandshake className="w-5 h-5 text-emerald-700 dark:text-emerald-300" />
                <h2 className="font-display text-lg font-bold">
                  Community Food Available to Collect
                </h2>
              </div>
              <Link
                href="/donations"
                className="text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:underline flex items-center gap-1"
              >
                Browse &amp; Request <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              {communityDonations.map((d) => (
                <Link
                  key={d.id}
                  href="/donations"
                  className="p-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] hover:border-emerald-400 transition-colors"
                >
                  <p className="font-semibold text-sm">{d.food_name}</p>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {d.quantity} {d.unit} • Shared by {d.donor_name}
                  </p>
                  <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-1">
                    Pickup: {d.pickup_location}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Main Two-Column Grid */}
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Urgent Expiry Alerts */}
          <div className="lg:col-span-2 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
                <h2 className="font-display text-xl font-bold">
                  Needs Attention Soon
                </h2>
              </div>
              <Link
                href="/alerts"
                className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1"
              >
                All Alerts <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {!alerts || alerts.alerts.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-mint)]/50 p-6 text-center">
                <p className="font-display font-bold text-emerald-900 dark:text-emerald-200">
                  All clear! No urgent expiries right now.
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Add or scan groceries to keep your kitchen fresh.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {alerts.alerts.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)]"
                  >
                    <div>
                      <p className="font-semibold text-sm">{item.name}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {item.quantity} {item.unit} • {item.category}
                      </p>
                    </div>
                    <ExpiryBadge
                      status={item.expiry_status}
                      label={item.expiry_label}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Suggested Recipes */}
          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ChefHat className="w-5 h-5 text-emerald-600" />
                <h2 className="font-display text-xl font-bold">
                  Suggested Recipes
                </h2>
              </div>
              <Link
                href="/recipes"
                className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                See All
              </Link>
            </div>

            <div className="space-y-3">
              {recipes.map((r) => (
                <Link
                  key={r.id}
                  href="/recipes"
                  className="block p-3.5 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)] hover:border-emerald-400 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm flex items-center gap-2">
                      <span className="text-xl">{r.emoji}</span>
                      {r.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                      {r.match_score}% match
                    </span>
                  </div>
                  {r.expiring_ingredients.length > 0 && (
                    <p className="text-xs text-amber-700 dark:text-amber-300 mt-1.5 font-medium">
                      Uses expiring: {r.expiring_ingredients.join(", ")}
                    </p>
                  )}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Recently Added & Recent Activity */}
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-xl font-bold">Recently Added</h2>
              <Link
                href="/inventory"
                className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Open Inventory
              </Link>
            </div>
            {recentItems.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                No food items yet. Click &ldquo;Add Food&rdquo; or &ldquo;Scan Food&rdquo; to begin!
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)]"
                  >
                    <div>
                      <p className="font-semibold text-sm">{item.name}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {item.quantity} {item.unit} • {item.date_type}: {item.expiry_date}
                      </p>
                    </div>
                    <ExpiryBadge
                      status={item.expiry_status}
                      label={item.expiry_label}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-xl font-bold">Recent Activity</h2>
              <Link
                href="/reports"
                className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Analytics
              </Link>
            </div>
            {!stats || stats.recent_activity.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                Your kitchen activity log will appear here as you add, consume, or donate food.
              </p>
            ) : (
              <div className="space-y-2.5">
                {stats.recent_activity.slice(0, 5).map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)] text-sm"
                  >
                    <div>
                      <p className="font-semibold">{act.item_name}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {act.details || act.action}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-200">
                      {act.action.replace("_", " ")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <FoodItemModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSaved={loadDashboard}
      />
    </AppShell>
  );
}
