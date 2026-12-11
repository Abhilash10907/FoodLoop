"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Upload, X } from "lucide-react";
import { api } from "@/lib/api";
import {
  FOOD_CATEGORIES,
  FOOD_STORAGE_TYPES,
  FOOD_UNITS,
  type DateType,
  type FoodItem,
  type StorageType,
} from "@/lib/types";

interface FoodItemModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingItem?: FoodItem | null;
  defaultCategory?: string;
}

export function FoodItemModal({
  open,
  onClose,
  onSaved,
  editingItem,
  defaultCategory = "Vegetables",
}: FoodItemModalProps) {
  const todayStr = new Date().toISOString().slice(0, 10);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("Vegetables");
  const [quantity, setQuantity] = useState<string>("1");
  const [unit, setUnit] = useState<string>("pcs");
  const [purchaseDate, setPurchaseDate] = useState(todayStr);
  const [hasPrintedExpiry, setHasPrintedExpiry] = useState(true);
  const [expiryDate, setExpiryDate] = useState(todayStr);
  const [freshnessReminderDate, setFreshnessReminderDate] = useState("");
  const [storageType, setStorageType] = useState<StorageType>("Room Temperature");
  const [suggestingFreshness, setSuggestingFreshness] = useState(false);
  const [mfgDate, setMfgDate] = useState("");
  const [dateType, setDateType] = useState<DateType>("Expiry");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [barcode, setBarcode] = useState("");
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (editingItem) {
      setName(editingItem.name);
      setCategory(editingItem.category);
      setQuantity(String(editingItem.quantity));
      setUnit(editingItem.unit);
      setPurchaseDate(editingItem.purchase_date);
      setMfgDate(editingItem.mfg_date || "");
      setHasPrintedExpiry(editingItem.has_printed_expiry !== false && Boolean(editingItem.expiry_date));
      setExpiryDate(editingItem.expiry_date || "");
      setFreshnessReminderDate(editingItem.freshness_reminder_date || "");
      setStorageType(editingItem.storage_type || "Room Temperature");
      setDateType(editingItem.date_type);
      setPurchasePrice(
        editingItem.purchase_price !== null && editingItem.purchase_price !== undefined
          ? String(editingItem.purchase_price)
          : ""
      );
      setBarcode(editingItem.barcode || "");
      setImagePath(editingItem.image_path || null);
    } else {
      setName("");
      setCategory(defaultCategory);
      setQuantity("1");
      setUnit(defaultCategory === "Medicine" ? "strip" : "pcs");
      setPurchaseDate(todayStr);
      setMfgDate("");
      setHasPrintedExpiry(true);
      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 5);
      setExpiryDate(nextWeek.toISOString().slice(0, 10));
      setFreshnessReminderDate("");
      setStorageType("Room Temperature");
      setDateType("Expiry");
      setPurchasePrice("");
      setBarcode("");
      setImagePath(null);
    }
    setError(null);
  }, [editingItem, open, todayStr, defaultCategory]);

  if (!open) return null;

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.scan.uploadImage(file);
      setImagePath(res.image_path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const qtyNum = parseFloat(quantity);
    if (!name.trim()) {
      setError("Please enter a food name.");
      return;
    }
    if (isNaN(qtyNum) || qtyNum <= 0) {
      setError("Quantity must be greater than zero.");
      return;
    }
    if (hasPrintedExpiry && !expiryDate) {
      setError("Please enter the printed expiry date or uncheck 'Has printed expiry date'.");
      return;
    }
    if (hasPrintedExpiry && expiryDate && expiryDate < purchaseDate) {
      setError("Expiry date cannot be earlier than purchase date.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category,
        quantity: qtyNum,
        unit,
        purchase_date: purchaseDate,
        mfg_date: mfgDate || null,
        has_printed_expiry: hasPrintedExpiry,
        expiry_date: hasPrintedExpiry && expiryDate ? expiryDate : null,
        freshness_reminder_date: !hasPrintedExpiry && freshnessReminderDate ? freshnessReminderDate : null,
        storage_type: storageType,
        date_type: dateType,
        purchase_price: purchasePrice ? parseFloat(purchasePrice) : null,
        barcode: barcode.trim() || null,
        image_path: imagePath,
      };
      if (editingItem) {
        await api.items.update(editingItem.id, payload);
      } else {
        await api.items.create(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save food item.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-[var(--bg-card)] rounded-t-3xl sm:rounded-3xl border border-[var(--border-soft)] shadow-2xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display text-2xl font-bold text-emerald-950 dark:text-white">
            {editingItem ? "Edit Food Item" : "Add Food to Pantry"}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-full hover:bg-[var(--bg-mint)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
              Food Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Fresh Tomatoes, Amul Milk"
              className="w-full px-4 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {FOOD_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Quantity *
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-4 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Unit
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3.5 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Purchase Date *
              </label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3.5 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Storage Type
              </label>
              <select
                value={storageType}
                onChange={(e) => setStorageType(e.target.value as StorageType)}
                className="w-full px-3.5 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {FOOD_STORAGE_TYPES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] px-4 py-3 text-xs font-bold text-emerald-950 cursor-pointer">
            <input
              type="checkbox"
              checked={hasPrintedExpiry}
              onChange={(e) => setHasPrintedExpiry(e.target.checked)}
              className="h-4 w-4 rounded border-emerald-400 text-emerald-700"
            />
            This item has a printed expiry / use-by date (uncheck for fresh produce, rice, or loose spices)
          </label>

          {hasPrintedExpiry ? (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Printed Expiry Date *
              </label>
              <input
                type="date"
                required
                value={expiryDate}
                min={purchaseDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3.5 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          ) : (
            <div className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-sky-900">
                  Estimated Freshness Reminder (Optional)
                </label>
                <button
                  type="button"
                  disabled={suggestingFreshness || !name.trim()}
                  onClick={async () => {
                    setSuggestingFreshness(true);
                    try {
                      const res = await api.items.suggestFreshness({
                        name: name.trim(),
                        category,
                        storage_type: storageType,
                        purchase_date: purchaseDate,
                      });
                      setFreshnessReminderDate(res.suggested_date || "");
                    } finally {
                      setSuggestingFreshness(false);
                    }
                  }}
                  className="rounded-full bg-sky-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-sky-800 disabled:opacity-50"
                >
                  {suggestingFreshness ? "Suggesting..." : "Suggest Estimate"}
                </button>
              </div>
              <input
                type="date"
                value={freshnessReminderDate}
                min={purchaseDate}
                onChange={(e) => setFreshnessReminderDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-2xl border border-sky-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <p className="text-[11px] text-sky-800">
                Estimates remind you to check freshness—they never mark food as officially expired.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                MFG Date (Optional)
              </label>
              <input
                type="date"
                value={mfgDate}
                onChange={(e) => setMfgDate(e.target.value)}
                className="w-full px-3.5 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Purchase Price ₹ (Optional)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                placeholder="e.g., 60.00"
                className="w-full px-4 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Barcode / GTIN (Optional)
              </label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="e.g., 8901234567890"
                className="w-full px-4 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border border-dashed border-emerald-400 bg-[var(--bg-mint)]/50 text-sm font-semibold cursor-pointer hover:bg-[var(--bg-mint)] transition-colors">
                {uploading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                {imagePath ? "Photo Attached ✓" : "Attach Photo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3.5 rounded-2xl border border-[var(--border-soft)] font-semibold text-sm hover:bg-[var(--bg-mint)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3.5 rounded-2xl bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm shadow-md disabled:opacity-60 flex items-center justify-center gap-2 dark:bg-emerald-500 dark:text-emerald-950"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingItem ? "Save Changes" : "Add to Pantry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
