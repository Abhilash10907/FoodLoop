"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  Check,
  ChefHat,
  HeartHandshake,
  Loader2,
  Mail,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ExpiryBadge } from "@/components/ExpiryBadge";
import { api } from "@/lib/api";
import type { AlertsResponse, FoodItem } from "@/lib/types";

export default function AlertsPage() {
  const [data, setData] = useState<AlertsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notifStatus, setNotifStatus] = useState<string>("default");
  const [emailConfigured, setEmailConfigured] = useState<boolean>(false);
  const [recipientEmail, setRecipientEmail] = useState<string>("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const [res, emailRes] = await Promise.allSettled([
        api.alerts.list(),
        api.alerts.emailStatus(),
      ]);
      if (res.status === "fulfilled") setData(res.value);
      if (emailRes.status === "fulfilled") {
        setEmailConfigured(emailRes.value.email_configured);
        setRecipientEmail(emailRes.value.recipient);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAlerts();
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifStatus(Notification.permission);
    }
  }, [loadAlerts]);

  const enableBrowserNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    setNotifStatus(perm);
    if (perm === "granted" && data) {
      new Notification("FoodLoop Expiry Reminders Enabled", {
        body: `You have ${data.counts.total_urgent} item(s) needing attention.`,
      });
    }
  };

  const handleSendGmailAlert = async () => {
    if (sendingEmail) return;
    setSendingEmail(true);
    setEmailFeedback(null);
    try {
      const res = await api.alerts.sendEmail();
      setEmailFeedback({ type: "success", text: res.message });
    } catch (err) {
      setEmailFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not send Gmail alert.",
      });
    } finally {
      setSendingEmail(false);
    }
  };

  const handleConsumed = async (item: FoodItem) => {
    await api.items.update(item.id, { mark_consumed: true });
    loadAlerts();
  };

  const handleDelete = async (item: FoodItem) => {
    await api.items.remove(item.id);
    loadAlerts();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
              Expiry Alerts &amp; Notifications
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Items expiring within {data?.threshold_days ?? 3} days or already expired, sorted by urgency.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={handleSendGmailAlert}
              disabled={sendingEmail}
              title={
                emailConfigured
                  ? `Send urgent alerts to ${recipientEmail}`
                  : "Configure SMTP_USER & SMTP_PASSWORD in backend/.env"
              }
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm transition-colors disabled:opacity-60 dark:bg-emerald-500 dark:text-emerald-950"
            >
              {sendingEmail ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mail className="w-4 h-4" />
              )}
              {sendingEmail ? "Sending to Gmail..." : "Send Alerts to Gmail"}
            </button>

            {notifStatus !== "granted" && (
              <button
                onClick={enableBrowserNotifications}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[var(--bg-mint)] hover:bg-emerald-200 text-emerald-900 font-bold text-sm transition-colors"
              >
                <BellRing className="w-4 h-4" />
                Enable Browser Alerts
              </button>
            )}
          </div>
        </div>

        {emailFeedback && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-semibold ${
              emailFeedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                : "bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
            }`}
          >
            {emailFeedback.text}
          </div>
        )}

        {/* Summary Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div className="rounded-3xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 p-4">
            <p className="text-xs font-bold uppercase text-red-700 dark:text-red-300">
              Expired
            </p>
            <p className="font-display text-3xl font-bold text-red-800 dark:text-red-200 mt-1">
              {data?.counts.expired ?? 0}
            </p>
          </div>
          <div className="rounded-3xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4">
            <p className="text-xs font-bold uppercase text-amber-800 dark:text-amber-300">
              Expiring Soon
            </p>
            <p className="font-display text-3xl font-bold text-amber-900 dark:text-amber-200 mt-1">
              {data?.counts.expiring_soon ?? 0}
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4">
            <p className="text-xs font-bold uppercase text-[var(--text-muted)]">
              Total Urgent
            </p>
            <p className="font-display text-3xl font-bold mt-1">
              {data?.counts.total_urgent ?? 0}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-24 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] animate-pulse"
              />
            ))}
          </div>
        ) : !data || data.alerts.length === 0 ? (
          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-10 text-center">
            <Bell className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
            <h2 className="font-display text-xl font-bold">Zero Urgent Alerts!</h2>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Everything in your pantry is fresh. Keep up the great work!
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {data.alerts.map((item) => (
              <div
                key={item.id}
                className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="font-display text-lg font-bold">{item.name}</h3>
                    <ExpiryBadge
                      status={item.expiry_status}
                      label={item.expiry_label}
                    />
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {item.quantity} {item.unit} • {item.category} • {item.date_type}:{" "}
                    <span className="font-semibold">{item.expiry_date}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleConsumed(item)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Mark Consumed
                  </button>

                  {item.expiry_status !== "expired" && (
                    <>
                      <Link
                        href="/recipes"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold"
                      >
                        <ChefHat className="w-3.5 h-3.5" />
                        Cook Now
                      </Link>
                      <Link
                        href={`/donations?fromItem=${item.id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-900 text-xs font-bold"
                      >
                        <HeartHandshake className="w-3.5 h-3.5" />
                        Donate
                      </Link>
                    </>
                  )}

                  <button
                    onClick={() => handleDelete(item)}
                    aria-label="Delete item"
                    className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
