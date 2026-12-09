"use client";

import { useEffect, useState } from "react";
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
import { Award, CheckCircle2, HeartHandshake, Package, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AnimatedCounter } from "@/components/AnimatedCounter";
import { api } from "@/lib/api";
import type { StatsResponse } from "@/lib/types";

export default function ReportsPage() {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.stats
      .get()
      .then(setStats)
      .finally(() => setLoading(false));
  }, []);

  const s = stats?.summary;

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
            Reports &amp; Waste Analytics
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Real-time insights calculated from your pantry, consumption, and donation records.
          </p>
        </div>

        {loading || !stats ? (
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
                <Package className="w-5 h-5 text-emerald-600 mb-2" />
                <p className="font-display text-2xl font-bold">
                  <AnimatedCounter value={s?.total_items_added ?? 0} />
                </p>
                <p className="text-xs text-[var(--text-muted)]">Total Added</p>
              </div>
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4">
                <CheckCircle2 className="w-5 h-5 text-teal-600 mb-2" />
                <p className="font-display text-2xl font-bold">
                  <AnimatedCounter value={s?.consumed_items ?? 0} />
                </p>
                <p className="text-xs text-[var(--text-muted)]">Consumed</p>
              </div>
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4">
                <XCircle className="w-5 h-5 text-red-500 mb-2" />
                <p className="font-display text-2xl font-bold">
                  <AnimatedCounter value={s?.expired_items ?? 0} />
                </p>
                <p className="text-xs text-[var(--text-muted)]">Expired</p>
              </div>
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4">
                <HeartHandshake className="w-5 h-5 text-sky-600 mb-2" />
                <p className="font-display text-2xl font-bold">
                  <AnimatedCounter value={s?.donated_items ?? 0} />
                </p>
                <p className="text-xs text-[var(--text-muted)]">Donated</p>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-3xl bg-emerald-900 text-white p-4 dark:bg-emerald-600">
                <Award className="w-5 h-5 text-emerald-300 mb-2" />
                <p className="font-display text-2xl font-bold">
                  <AnimatedCounter value={s?.waste_reduction_rate ?? 100} suffix="%" />
                </p>
                <p className="text-xs text-emerald-100">Waste Saved Rate</p>
              </div>
            </div>

            {/* Charts Grid */}
            <div className="grid lg:grid-cols-2 gap-6">
              {/* Weekly Activity */}
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs">
                <h2 className="font-display text-lg font-bold mb-4">
                  Weekly Kitchen Activity
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.weekly_activity}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="date" fontSize={12} />
                      <YAxis allowDecimals={false} fontSize={12} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="added" name="Added" fill="#22c55e" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="consumed" name="Consumed" fill="#0d9488" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="donated" name="Donated" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Consumed vs Expired */}
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs">
                <h2 className="font-display text-lg font-bold mb-4">
                  Consumed vs Donated vs Expired
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={stats.consumed_vs_expired}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={4}
                      >
                        {stats.consumed_vs_expired.map((entry) => (
                          <Cell key={entry.name} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Monthly Activity */}
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs">
                <h2 className="font-display text-lg font-bold mb-4">
                  Monthly Trend (Last 6 Months)
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={stats.monthly_activity}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="month" fontSize={12} />
                      <YAxis allowDecimals={false} fontSize={12} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="added" name="Added" stroke="#22c55e" strokeWidth={2.5} />
                      <Line type="monotone" dataKey="consumed" name="Consumed" stroke="#0d9488" strokeWidth={2.5} />
                      <Line type="monotone" dataKey="expired" name="Expired" stroke="#ef4444" strokeWidth={2.5} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Category Breakdown */}
              <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs">
                <h2 className="font-display text-lg font-bold mb-4">
                  Food Category Breakdown
                </h2>
                {stats.category_breakdown.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-sm text-[var(--text-muted)]">
                    Add food items to see category analytics.
                  </div>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats.category_breakdown}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                        <XAxis dataKey="category" fontSize={11} />
                        <YAxis allowDecimals={false} fontSize={12} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="active" name="Active" stackId="a" fill="#22c55e" />
                        <Bar dataKey="consumed" name="Consumed" stackId="a" fill="#0d9488" />
                        <Bar dataKey="expired" name="Expired" stackId="a" fill="#ef4444" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
