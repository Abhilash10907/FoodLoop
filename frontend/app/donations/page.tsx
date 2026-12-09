"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import {
  FOOD_CATEGORIES,
  FOOD_UNITS,
  type Donation,
  type FoodItem,
} from "@/lib/types";

function DonationsContent() {
  const searchParams = useSearchParams();
  const fromItemId = searchParams.get("fromItem");
  const todayStr = new Date().toISOString().slice(0, 10);

  const [donations, setDonations] = useState<Donation[]>([]);
  const [eligibleItems, setEligibleItems] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [mineOnly, setMineOnly] = useState(false);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string>("");
  const [foodName, setFoodName] = useState("");
  const [formCategory, setFormCategory] = useState("Vegetables");
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("pcs");
  const [pickupLocation, setPickupLocation] = useState("");
  const [pickupNotes, setPickupNotes] = useState("");
  const [availabilityDate, setAvailabilityDate] = useState(todayStr);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [safetyConfirmed, setSafetyConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Request modal
  const [requestTarget, setRequestTarget] = useState<Donation | null>(null);
  const [requestMessage, setRequestMessage] = useState("");
  const [requestSaving, setRequestSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [donRes, itemsRes] = await Promise.all([
        api.donations.list({ search, category, mine: mineOnly }),
        api.items.list({ sort: "expiry_asc" }),
      ]);
      setDonations(donRes.donations);
      const safeItems = itemsRes.items.filter(
        (i) =>
          !i.is_consumed &&
          i.expiry_status !== "expired" &&
          i.category !== "Medicine"
      );
      setEligibleItems(safeItems);
    } finally {
      setLoading(false);
    }
  }, [search, category, mineOnly]);

  useEffect(() => {
    if (!search) {
      loadData();
      return;
    }
    const t = setTimeout(loadData, 150);
    return () => clearTimeout(t);
  }, [loadData, search]);

  useEffect(() => {
    if (fromItemId && eligibleItems.length > 0) {
      const match = eligibleItems.find((i) => String(i.id) === fromItemId);
      if (match) {
        setSelectedItemId(String(match.id));
        setFoodName(match.name);
        setFormCategory(match.category);
        setQuantity(String(match.quantity));
        setUnit(match.unit);
        setCreateOpen(true);
      }
    }
  }, [fromItemId, eligibleItems]);

  const handleSelectInventoryItem = (val: string) => {
    setSelectedItemId(val);
    const found = eligibleItems.find((i) => String(i.id) === val);
    if (found) {
      setFoodName(found.name);
      setFormCategory(found.category);
      setQuantity(String(found.quantity));
      setUnit(found.unit);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await api.scan.uploadImage(file);
      setImagePath(res.image_path);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Upload failed.");
    }
  };

  const handleCreateDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (!safetyConfirmed) {
      setFormError(
        "Please confirm that the food is suitable, unspoiled, and safe to share."
      );
      return;
    }

    setSubmitting(true);
    try {
      await api.donations.create({
        food_item_id: selectedItemId ? Number(selectedItemId) : null,
        food_name: foodName.trim(),
        category: formCategory,
        quantity: parseFloat(quantity),
        unit,
        pickup_location: pickupLocation.trim(),
        pickup_notes: pickupNotes.trim(),
        availability_date: availabilityDate,
        image_path: imagePath,
        safety_confirmed: true,
      });
      setCreateOpen(false);
      setFoodName("");
      setPickupLocation("");
      setPickupNotes("");
      setSafetyConfirmed(false);
      setSelectedItemId("");
      loadData();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to create donation."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleExpressInterest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget || requestSaving) return;
    setRequestSaving(true);
    try {
      await api.donations.requestInterest(requestTarget.id, requestMessage);
      setRequestTarget(null);
      setRequestMessage("");
      loadData();
    } finally {
      setRequestSaving(false);
    }
  };

  const handleUpdateStatus = async (id: number, status: string) => {
    await api.donations.update(id, { status });
    loadData();
  };

  const handleRequestAction = async (
    donationId: number,
    requestId: number,
    status: string
  ) => {
    await api.donations.updateRequest(donationId, requestId, status);
    loadData();
  };

  const statusBadge = (status: Donation["status"]) => {
    const map = {
      available: "bg-emerald-100 text-emerald-800",
      reserved: "bg-amber-100 text-amber-900",
      collected: "bg-sky-100 text-sky-900",
      cancelled: "bg-gray-200 text-gray-700",
    };
    return map[status] || map.available;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
            Community Food Sharing
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Share safe, unspoiled surplus food with neighbours and local community members.
          </p>
        </div>

        <button
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm shadow-sm dark:bg-emerald-500 dark:text-emerald-950"
        >
          <Plus className="w-4 h-4" />
          Share Surplus Food
        </button>
      </div>

      {/* Safety Notice */}
      <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3.5 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p>
          <strong>Community Safety Guidelines:</strong> Expired food cannot be listed for donation. Donors confirm food is fresh and properly stored; FoodLoop facilitates community sharing and does not certify food safety.
        </p>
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
              placeholder="Search food or pickup location..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
            />
          </div>

          <button
            onClick={() => setMineOnly((v) => !v)}
            className={`px-4 py-2.5 rounded-2xl text-xs font-bold border transition-colors ${
              mineOnly
                ? "bg-emerald-900 text-white border-emerald-900"
                : "bg-[var(--bg-cream)] border-[var(--border-soft)] text-[var(--text-primary)]"
            }`}
          >
            {mineOnly ? "Showing My Listings" : "My Listings"}
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {["All", ...FOOD_CATEGORIES].map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap ${
                category === cat
                  ? "bg-emerald-900 text-white dark:bg-emerald-500 dark:text-emerald-950"
                  : "bg-[var(--bg-mint)]/60 text-[var(--text-muted)]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Donations Grid */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-52 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] animate-pulse"
            />
          ))}
        </div>
      ) : donations.length === 0 ? (
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-10 text-center">
          <HeartHandshake className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
          <p className="font-display text-xl font-bold">No donations found</p>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Be the first to share surplus food with your community!
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {donations.map((d) => (
            <div
              key={d.id}
              className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-200 mb-1.5">
                      {d.category}
                    </span>
                    <h3 className="font-display text-xl font-bold">{d.food_name}</h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Shared by {d.donor_name}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold capitalize ${statusBadge(
                      d.status
                    )}`}
                  >
                    {d.status}
                  </span>
                </div>

                <div className="text-xs text-[var(--text-muted)] space-y-1.5">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Quantity: {d.quantity} {d.unit}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    {d.pickup_location}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Available: {d.availability_date}
                  </p>
                  {d.pickup_notes && (
                    <p className="italic bg-[var(--bg-cream)] p-2 rounded-xl border border-[var(--border-soft)]">
                      &ldquo;{d.pickup_notes}&rdquo;
                    </p>
                  )}
                </div>
              </div>

              {/* Owner Controls vs Community Request */}
              {d.is_owner ? (
                <div className="pt-3 border-t border-[var(--border-soft)] space-y-3">
                  {d.requests && d.requests.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase text-[var(--text-muted)]">
                        Requests ({d.requests.length})
                      </p>
                      {d.requests.map((req) => (
                        <div
                          key={req.id}
                          className="p-2.5 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)] text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold">{req.requester_name}</span>
                            <span className="capitalize font-semibold text-emerald-700">
                              {req.status}
                            </span>
                          </div>
                          {req.message && <p className="opacity-80">{req.message}</p>}
                          {req.status === "pending" && (
                            <div className="flex gap-2 pt-1">
                              <button
                                onClick={() =>
                                  handleRequestAction(d.id, req.id, "accepted")
                                }
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                              >
                                Accept
                              </button>
                              <button
                                onClick={() =>
                                  handleRequestAction(d.id, req.id, "declined")
                                }
                                className="px-2.5 py-1 rounded-lg bg-red-100 text-red-700 font-bold"
                              >
                                Decline
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {d.status !== "collected" && (
                      <button
                        onClick={() => handleUpdateStatus(d.id, "collected")}
                        className="flex-1 py-2 px-3 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Collected
                      </button>
                    )}
                    {d.status === "available" && (
                      <button
                        onClick={() => handleUpdateStatus(d.id, "reserved")}
                        className="py-2 px-3 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold"
                      >
                        Mark Reserved
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="pt-3 border-t border-[var(--border-soft)]">
                  {d.user_has_requested ? (
                    <span className="block w-full text-center py-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-bold">
                      Interest Sent ✓
                    </span>
                  ) : d.status === "available" ? (
                    <button
                      onClick={() => setRequestTarget(d)}
                      className="w-full py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-bold dark:bg-emerald-500 dark:text-emerald-950"
                    >
                      Express Interest
                    </button>
                  ) : (
                    <span className="block w-full text-center py-2 rounded-xl bg-gray-100 text-gray-500 text-xs font-semibold capitalize">
                      Currently {d.status}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Donation Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-[var(--bg-card)] rounded-t-3xl sm:rounded-3xl border border-[var(--border-soft)] shadow-2xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-2xl font-bold">
                Share Surplus Food
              </h2>
              <button
                onClick={() => setCreateOpen(false)}
                className="p-2 rounded-full hover:bg-[var(--bg-mint)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateDonation} className="space-y-4">
              {formError && (
                <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                  {formError}
                </div>
              )}

              {eligibleItems.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase text-[var(--text-muted)] mb-1">
                    Link from Your Pantry (Non-Expired Only)
                  </label>
                  <select
                    value={selectedItemId}
                    onChange={(e) => handleSelectInventoryItem(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  >
                    <option value="">-- Or enter manually below --</option>
                    {eligibleItems.map((i) => (
                      <option key={i.id} value={String(i.id)}>
                        {i.name} ({i.quantity} {i.unit} • {i.expiry_label})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-[var(--text-muted)] mb-1">
                  Food Name *
                </label>
                <input
                  type="text"
                  required
                  value={foodName}
                  onChange={(e) => setFoodName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-bold uppercase text-[var(--text-muted)] mb-1">
                    Category
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-2.5 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  >
                    {FOOD_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-[var(--text-muted)] mb-1">
                    Qty *
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-[var(--text-muted)] mb-1">
                    Unit
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-2.5 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  >
                    {FOOD_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-[var(--text-muted)] mb-1">
                    Pickup Location *
                  </label>
                  <input
                    type="text"
                    required
                    value={pickupLocation}
                    onChange={(e) => setPickupLocation(e.target.value)}
                    placeholder="e.g., Koramangala 4th Block"
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-[var(--text-muted)] mb-1">
                    Available Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={todayStr}
                    value={availabilityDate}
                    onChange={(e) => setAvailabilityDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[var(--text-muted)] mb-1">
                  Pickup Instructions
                </label>
                <textarea
                  rows={2}
                  value={pickupNotes}
                  onChange={(e) => setPickupNotes(e.target.value)}
                  placeholder="e.g., Call on arrival, available between 5 PM - 8 PM"
                  className="w-full px-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                />
              </div>

              <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl border border-dashed border-emerald-400 bg-[var(--bg-mint)]/50 text-xs font-bold cursor-pointer">
                <Upload className="w-4 h-4" />
                {imagePath ? "Photo Attached ✓" : "Optional Food Photo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={safetyConfirmed}
                  onChange={(e) => setSafetyConfirmed(e.target.checked)}
                  className="mt-0.5 rounded accent-emerald-700"
                />
                <span>
                  I confirm this food is <strong>not expired</strong>, has been stored safely, and is suitable to share. I understand FoodLoop does not certify food safety.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-2xl bg-emerald-900 text-white font-bold text-sm flex items-center justify-center gap-2 dark:bg-emerald-500 dark:text-emerald-950"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Publish Donation Listing
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Express Interest Modal */}
      {requestTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleExpressInterest}
            className="w-full max-w-md bg-[var(--bg-card)] rounded-3xl border border-[var(--border-soft)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold">
                Request {requestTarget.food_name}
              </h3>
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                className="p-2 rounded-full hover:bg-[var(--bg-mint)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Send a quick message to {requestTarget.donor_name} to arrange pickup at {requestTarget.pickup_location}.
            </p>
            <textarea
              rows={3}
              value={requestMessage}
              onChange={(e) => setRequestMessage(e.target.value)}
              placeholder="Hi! I can pick this up today around 6 PM."
              className="w-full px-4 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
            />
            <button
              type="submit"
              disabled={requestSaving}
              className="w-full py-3 rounded-2xl bg-emerald-900 text-white font-bold text-sm"
            >
              {requestSaving ? "Sending..." : "Send Request"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export default function DonationsPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-sm">Loading donations...</div>}>
        <DonationsContent />
      </Suspense>
    </AppShell>
  );
}
