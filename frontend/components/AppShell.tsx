"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  Camera,
  ChefHat,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  ReceiptText,
  ScanLine,
  Sun,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { api } from "@/lib/api";
import { FoodLoopLogo } from "./FoodIllustrations";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/livescan", label: "LiveScan", icon: ScanLine },
  { href: "/receipts", label: "Receipt Scan", icon: ReceiptText },
  { href: "/inventory", label: "Inventory", icon: Package },
  { href: "/scan", label: "Photo Scan", icon: Camera },
  { href: "/alerts", label: "Expiry Alerts", icon: Bell },
  { href: "/recipes", label: "Recipes", icon: ChefHat },
  { href: "/donations", label: "Donations", icon: HeartHandshake },
  { href: "/expenses", label: "My Expenses", icon: Wallet },
  { href: "/reports", label: "Analytics", icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { dark, toggleDark } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const [urgentCount, setUrgentCount] = useState(0);
  const [communityDonationsCount, setCommunityDonationsCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    api.alerts
      .list()
      .then((res) => setUrgentCount(res.counts.total_urgent))
      .catch(() => {});
    api.donations
      .communityFeed()
      .then((res) => setCommunityDonationsCount(res.available_count))
      .catch(() => {});
  }, [user]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[var(--bg-cream)]">
        <FoodLoopLogo className="w-14 h-14 animate-bounce" />
        <p className="text-sm font-medium text-[var(--text-muted)]">
          Loading your FoodLoop kitchen...
        </p>
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-cream)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-68 lg:fixed lg:inset-y-0 border-r border-[var(--border-soft)] bg-[var(--bg-card)] px-4 py-6 z-30">
        <Link href="/dashboard" className="flex items-center gap-3 px-2 mb-8">
          <FoodLoopLogo className="w-10 h-10 shrink-0" />
          <div>
            <span className="font-display text-2xl font-bold tracking-tight text-emerald-900 dark:text-emerald-300">
              FoodLoop
            </span>
            <p className="text-[11px] text-[var(--text-muted)] -mt-1">
              Zero-Waste Kitchen
            </p>
          </div>
        </Link>

        <nav className="flex-1 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-all ${
                  active
                    ? "bg-emerald-900 text-white shadow-sm dark:bg-emerald-500 dark:text-emerald-950"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-mint)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-5 h-5" />
                  {item.label}
                </span>
                {item.href === "/alerts" && urgentCount > 0 && (
                  <span
                    className={`px-2 py-0.5 text-xs rounded-full font-bold ${
                      active
                        ? "bg-amber-400 text-emerald-950"
                        : "bg-red-500 text-white"
                    }`}
                  >
                    {urgentCount}
                  </span>
                )}
                {item.href === "/donations" && communityDonationsCount > 0 && (
                  <span
                    className={`px-2 py-0.5 text-xs rounded-full font-bold ${
                      active
                        ? "bg-emerald-200 text-emerald-950"
                        : "bg-emerald-600 text-white"
                    }`}
                  >
                    {communityDonationsCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-[var(--border-soft)] space-y-3">
          <button
            onClick={toggleDark}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--bg-mint)] transition-colors"
          >
            <span className="flex items-center gap-3">
              {dark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              {dark ? "Light Mode" : "Dark Mode"}
            </span>
          </button>

          <div className="flex items-center gap-3 px-2 py-2 rounded-2xl bg-[var(--bg-mint)]/60">
            {user.profile_image ? (
              <img
                src={user.profile_image}
                alt={user.name}
                className="w-9 h-9 rounded-full object-cover border border-emerald-300"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-sm">
                {user.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate">{user.name}</p>
              <p className="text-xs text-[var(--text-muted)] truncate">{user.email}</p>
            </div>
            <button
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 rounded-xl text-[var(--text-muted)] hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-68 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[var(--bg-card)]/90 backdrop-blur-md border-b border-[var(--border-soft)]">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <FoodLoopLogo className="w-8 h-8" />
            <span className="font-display text-xl font-bold text-emerald-900 dark:text-emerald-300">
              FoodLoop
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/alerts"
              aria-label="Expiry alerts"
              className="relative p-2.5 rounded-full bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-200"
            >
              <Bell className="w-5 h-5" />
              {urgentCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {urgentCount}
                </span>
              )}
            </Link>
            <button
              onClick={toggleDark}
              aria-label="Toggle dark mode"
              className="p-2.5 rounded-full bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-200"
            >
              {dark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
            </button>
            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="p-2.5 rounded-full bg-emerald-900 text-white dark:bg-emerald-500 dark:text-emerald-950"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 top-[61px] z-40 bg-[var(--bg-card)] p-4 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-between px-4 py-3.5 rounded-2xl text-base font-semibold ${
                      active
                        ? "bg-emerald-900 text-white"
                        : "bg-[var(--bg-mint)]/50 text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-5 h-5" />
                      {item.label}
                    </span>
                    {item.href === "/alerts" && urgentCount > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-red-500 text-white text-xs font-bold">
                        {urgentCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[var(--border-soft)] flex items-center justify-between">
              <div className="flex items-center gap-3">
                {user.profile_image ? (
                  <img
                    src={user.profile_image}
                    alt={user.name}
                    className="w-10 h-10 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="font-semibold text-sm">{user.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">{user.email}</p>
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-50 text-red-700 font-semibold text-sm"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 min-w-0 overflow-x-clip px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-card)]/95 backdrop-blur-md border-t border-[var(--border-soft)] px-2 py-1.5 flex items-center justify-around">
          <Link
            href="/dashboard"
            className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold ${
              pathname === "/dashboard" ? "text-emerald-700 dark:text-emerald-400" : "text-[var(--text-muted)]"
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            Home
          </Link>
          <Link
            href="/inventory"
            className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold ${
              pathname === "/inventory" ? "text-emerald-700 dark:text-emerald-400" : "text-[var(--text-muted)]"
            }`}
          >
            <Package className="w-5 h-5" />
            Pantry
          </Link>
          <Link
            href="/scan"
            className="flex flex-col items-center justify-center -mt-5 w-14 h-14 rounded-full bg-emerald-800 text-white shadow-lg border-4 border-[var(--bg-cream)] active:scale-95 transition-transform"
            aria-label="Scan Food"
          >
            <Camera className="w-6 h-6" />
          </Link>
          <Link
            href="/recipes"
            className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold ${
              pathname === "/recipes" ? "text-emerald-700 dark:text-emerald-400" : "text-[var(--text-muted)]"
            }`}
          >
            <ChefHat className="w-5 h-5" />
            Recipes
          </Link>
          <Link
            href="/donations"
            className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold ${
              pathname === "/donations" ? "text-emerald-700 dark:text-emerald-400" : "text-[var(--text-muted)]"
            }`}
          >
            <HeartHandshake className="w-5 h-5" />
            Donate
          </Link>
        </nav>
      </div>
    </div>
  );
}
