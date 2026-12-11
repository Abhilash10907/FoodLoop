"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ReceiptText,
  ShoppingBag,
  TrendingDown,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AnimatedCounter } from "@/components/AnimatedCounter";
import { api } from "@/lib/api";
import type { ExpensesResponse } from "@/lib/types";

const CHART_COLORS = [
  "#16a34a",
  "#0ea5e9",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
  "#ef4444",
];

export default function ExpensesPage() {
  const [data, setData] = useState<ExpensesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("month");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [budgetInput, setBudgetInput] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.expenses.get({
        period,
        start_date: period === "custom" ? startDate : undefined,
        end_date: period === "custom" ? endDate : undefined,
      });
      setData(res);
      setBudgetInput(
        res.budget.monthly_budget > 0 ? String(res.budget.monthly_budget) : ""
      );
    } finally {
      setLoading(false);
    }
  }, [period, startDate, endDate]);

  useEffect(() => {
    if (period === "custom" && (!startDate || !endDate)) return;
    loadExpenses();
  }, [loadExpenses, period, startDate, endDate]);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingBudget) return;
    setSavingBudget(true);
    try {
      await api.expenses.updateBudget(Number(budgetInput || 0));
      await loadExpenses();
    } finally {
      setSavingBudget(false);
    }
  };

  const s = data?.summary;
  const b = data?.budget;
  const w = data?.waste_financials;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white flex items-center gap-2.5">
              <Wallet className="w-7 h-7 text-emerald-600" />
              My Expenses &amp; Waste Cost
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Track grocery spending, monthly budget, and money lost to expired food.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: "week", label: "This Week" },
              { id: "month", label: "This Month" },
              { id: "last_month", label: "Last Month" },
              { id: "year", label: "This Year" },
              { id: "custom", label: "Custom" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setPeriod(tab.id)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold transition-colors ${
                  period === tab.id
                    ? "bg-emerald-900 text-white dark:bg-emerald-500 dark:text-emerald-950"
                    : "bg-[var(--bg-card)] border border-[var(--border-soft)] text-[var(--text-muted)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {period === "custom" && (
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 flex flex-wrap items-center gap-3">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
            />
            <span className="text-xs font-bold text-[var(--text-muted)]">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
            />
          </div>
        )}

        {loading || !data ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <>
            {/* KPI Row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4">
                <p className="text-xs text-[var(--text-muted)] font-semibold">This Month</p>
                <p className="font-display text-2xl font-bold mt-1">
                  ₹<AnimatedCounter value={s?.spent_this_month ?? 0} />
                </p>
              </div>
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4">
                <p className="text-xs text-[var(--text-muted)] font-semibold">This Year</p>
                <p className="font-display text-2xl font-bold mt-1">
                  ₹<AnimatedCounter value={s?.spent_this_year ?? 0} />
                </p>
              </div>
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4">
                <p className="text-xs text-[var(--text-muted)] font-semibold">Shopping Trips</p>
                <p className="font-display text-2xl font-bold mt-1">
                  <AnimatedCounter value={s?.shopping_trips ?? 0} />
                </p>
              </div>
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4">
                <p className="text-xs text-[var(--text-muted)] font-semibold">Avg per Trip</p>
                <p className="font-display text-2xl font-bold mt-1">
                  ₹<AnimatedCounter value={s?.avg_per_trip ?? 0} />
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-3xl bg-emerald-900 text-white p-4">
                <p className="text-xs text-emerald-100 font-semibold">Top Category</p>
                <p className="font-display text-xl font-bold mt-1 truncate">
                  {s?.highest_spending_category || "N/A"}
                </p>
              </div>
            </div>

            {/* Monthly Budget + Money Lost to Waste */}
            <div className="grid lg:grid-cols-2 gap-6">
              {/* Budget Card */}
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold">Monthly Grocery Budget</h2>
                  {b && b.warning_level !== "ok" && (
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${
                        b.warning_level === "exceeded"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {b.warning_level === "exceeded" ? "Budget Exceeded" : "Approaching Limit"}
                    </span>
                  )}
                </div>

                <form onSubmit={handleSaveBudget} className="flex gap-2">
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    placeholder="Set monthly limit (₹)"
                    className="flex-1 px-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  />
                  <button
                    type="submit"
                    disabled={savingBudget}
                    className="px-5 py-2.5 rounded-2xl bg-emerald-900 text-white font-bold text-sm"
                  >
                    Save Limit
                  </button>
                </form>

                {b && b.monthly_budget > 0 && (
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-semibold">
                      <span>Spent: ₹{b.amount_spent.toFixed(2)}</span>
                      <span>
                        {b.remaining_budget >= 0
                          ? `Remaining: ₹${b.remaining_budget.toFixed(2)}`
                          : `Over by: ₹${Math.abs(b.remaining_budget).toFixed(2)}`}
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-[var(--bg-mint)] overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          b.warning_level === "exceeded"
                            ? "bg-red-500"
                            : b.warning_level === "approaching"
                            ? "bg-amber-500"
                            : "bg-emerald-600"
                        }`}
                        style={{ width: `${Math.min(100, b.percent_used)}%` }}
                      />
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      {b.percent_used}% of ₹{b.monthly_budget.toFixed(2)} monthly budget used.
                    </p>
                  </div>
                )}
              </div>

              {/* Waste Financial Impact Card */}
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs space-y-4">
                <h2 className="font-display text-xl font-bold flex items-center gap-2">
                  <TrendingDown className="w-5 h-5 text-red-500" />
                  Food Value &amp; Waste Loss
                </h2>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)]">
                    <p className="text-xs text-[var(--text-muted)]">Money Spent (Tracked)</p>
                    <p className="font-display text-xl font-bold mt-0.5">
                      ₹{w?.money_spent_groceries.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200">
                    <p className="text-xs text-emerald-800 dark:text-emerald-300">Consumed Value</p>
                    <p className="font-display text-xl font-bold text-emerald-900 dark:text-emerald-200 mt-0.5">
                      ₹{w?.money_consumed.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200">
                    <p className="text-xs text-red-700 dark:text-red-300">Lost to Expired Food</p>
                    <p className="font-display text-xl font-bold text-red-800 dark:text-red-200 mt-0.5">
                      ₹{w?.money_lost_expired.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200">
                    <p className="text-xs text-sky-800 dark:text-sky-300">Donated Value</p>
                    <p className="font-display text-xl font-bold text-sky-900 dark:text-sky-200 mt-0.5">
                      ₹{w?.money_donated.toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Charts */}
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs">
                <h2 className="font-display text-lg font-bold mb-4">Weekly Spending</h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.weekly_trend}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="date" fontSize={12} />
                      <YAxis fontSize={12} />
                      <Tooltip />
                      <Bar dataKey="amount" name="Spent (₹)" fill="#16a34a" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs">
                <h2 className="font-display text-lg font-bold mb-4">Monthly Spending Trend</h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.monthly_trend}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="month" fontSize={12} />
                      <YAxis fontSize={12} />
                      <Tooltip />
                      <Line type="monotone" dataKey="amount" name="Spent (₹)" stroke="#0ea5e9" strokeWidth={2.5} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs">
                <h2 className="font-display text-lg font-bold mb-4">Category-wise Spending</h2>
                {data.category_expenses.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-sm text-[var(--text-muted)]">
                    No category spending recorded in this period.
                  </div>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.category_expenses}
                          dataKey="amount"
                          nameKey="category"
                          cx="50%"
                          cy="50%"
                          innerRadius={50}
                          outerRadius={85}
                        >
                          {data.category_expenses.map((_, idx) => (
                            <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs">
                <h2 className="font-display text-lg font-bold mb-4">Store-wise Spending</h2>
                {data.store_expenses.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-sm text-[var(--text-muted)]">
                    Scan receipts to see store-wise spending.
                  </div>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.store_expenses} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                        <XAxis type="number" fontSize={12} />
                        <YAxis type="category" dataKey="store" width={110} fontSize={11} />
                        <Tooltip />
                        <Bar dataKey="amount" name="Spent (₹)" fill="#0d9488" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Recent Receipts & Latest Purchases */}
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs space-y-3">
                <h2 className="font-display text-lg font-bold flex items-center gap-2">
                  <ReceiptText className="w-5 h-5 text-emerald-600" />
                  Recently Uploaded Receipts
                </h2>
                {data.recent_receipts.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)]">No receipts yet.</p>
                ) : (
                  data.recent_receipts.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)] text-sm"
                    >
                      <div>
                        <p className="font-semibold">{r.store_name}</p>
                        <p className="text-xs text-[var(--text-muted)]">{r.purchase_date}</p>
                      </div>
                      <span className="font-display font-bold">₹{r.total_amount.toFixed(2)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs space-y-3">
                <h2 className="font-display text-lg font-bold flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-emerald-600" />
                  Latest Purchases
                </h2>
                {data.latest_purchases.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)]">No purchases recorded yet.</p>
                ) : (
                  data.latest_purchases.slice(0, 6).map((p, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)] text-sm"
                    >
                      <div>
                        <p className="font-semibold">{p.name}</p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {p.quantity} {p.unit} • {p.store_name} ({p.purchase_date})
                        </p>
                      </div>
                      <span className="font-display font-bold">₹{p.total_price.toFixed(2)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
