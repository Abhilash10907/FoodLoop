"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  ReceiptText,
  ScanLine,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import {
  FOOD_CATEGORIES,
  FOOD_UNITS,
  type Receipt,
  type ReceiptItem,
} from "@/lib/types";

export default function ReceiptsPage() {
  const router = useRouter();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  // Upload & Camera states
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPdf, setIsPdf] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  // Extraction & Review states
  const [processing, setProcessing] = useState(false);
  const [draft, setDraft] = useState<Receipt | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadReceipts = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await api.receipts.list();
      setReceipts(res.receipts);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadReceipts();
  }, [loadReceipts]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch {
      setError("Camera access denied. Please upload a receipt image or PDF instead.");
    }
  };

  const captureReceipt = () => {
    if (!videoRef.current) return;
    const v = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth || 1280;
    canvas.height = v.videoHeight || 1600;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `receipt-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        setSelectedFile(file);
        setIsPdf(false);
        setPreviewUrl(URL.createObjectURL(blob));
        stopCamera();
      },
      "image/jpeg",
      0.92
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    const pdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    setIsPdf(pdf);
    setPreviewUrl(pdf ? null : URL.createObjectURL(file));
    setDraft(null);
    setError(null);
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setIsPdf(false);
    setDraft(null);
    setError(null);
  };

  const processReceipt = async () => {
    if (!selectedFile || processing) return;
    setProcessing(true);
    setError(null);
    setSuccessMsg(null);
    try {
      let ocrText = "";
      if (!isPdf && previewUrl) {
        const Tesseract = (await import("tesseract.js")).default;
        const res = await Tesseract.recognize(previewUrl, "eng");
        ocrText = res.data.text || "";
      }
      const res = await api.receipts.scan(selectedFile, ocrText);
      setDraft(res.extracted);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not process receipt."
      );
    } finally {
      setProcessing(false);
    }
  };

  const startManualReceipt = () => {
    setDraft({
      store_name: "",
      purchase_date: todayStr,
      discount: 0,
      tax: 0,
      total_amount: 0,
      currency: "INR",
      has_total_mismatch: false,
      items: [
        {
          name: "",
          quantity: 1,
          unit: "pcs",
          unit_price: 0,
          total_price: 0,
          category: "Other",
          confidence: "high",
          verified: true,
        },
      ],
    });
  };

  const updateDraftItem = (idx: number, patch: Partial<ReceiptItem>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextItems = prev.items.map((it, i) => {
        if (i !== idx) return it;
        const updated = { ...it, ...patch };
        if ("quantity" in patch || "unit_price" in patch) {
          updated.total_price = Number(
            (Number(updated.quantity || 0) * Number(updated.unit_price || 0)).toFixed(2)
          );
        }
        return updated;
      });
      const sum = nextItems.reduce((acc, it) => acc + Number(it.total_price || 0), 0);
      const expected = Number((sum - (prev.discount || 0) + (prev.tax || 0)).toFixed(2));
      const mismatch =
        prev.total_amount > 0 && Math.abs(expected - prev.total_amount) > 1.5;
      return {
        ...prev,
        items: nextItems,
        subtotal: Number(sum.toFixed(2)),
        has_total_mismatch: mismatch,
        mismatch_note: mismatch
          ? `Recalculated sum (₹${expected.toFixed(2)}) differs from bill total (₹${prev.total_amount.toFixed(2)}).`
          : null,
      };
    });
  };

  const addDraftRow = () => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            items: [
              ...prev.items,
              {
                name: "",
                quantity: 1,
                unit: "pcs",
                unit_price: 0,
                total_price: 0,
                category: "Other",
                confidence: "high",
                verified: true,
              },
            ],
          }
        : prev
    );
  };

  const removeDraftRow = (idx: number) => {
    setDraft((prev) =>
      prev ? { ...prev, items: prev.items.filter((_, i) => i !== idx) } : prev
    );
  };

  const saveDraftReceipt = async (goToLiveScan: boolean) => {
    if (!draft || saving) return;
    setError(null);
    if (!draft.store_name.trim()) {
      setError("Please enter the store name.");
      return;
    }
    const validItems = draft.items.filter((i) => i.name.trim());
    if (validItems.length === 0) {
      setError("Add at least one receipt line item.");
      return;
    }

    setSaving(true);
    try {
      await api.receipts.create({
        ...draft,
        items: validItems,
        status: "pending",
      });
      setSuccessMsg(
        "Receipt saved! You can now scan product expiry labels in LiveScan to auto-match prices."
      );
      setDraft(null);
      clearSelectedFile();
      await loadReceipts();
      if (goToLiveScan) {
        router.push("/livescan");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save receipt.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReceipt = async (id: number) => {
    await api.receipts.remove(id);
    loadReceipts();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white flex items-center gap-2.5">
              <ReceiptText className="w-7 h-7 text-emerald-600" />
              Smart Receipt Scanner
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Scan grocery bills (photo or PDF) to extract store, prices, and items—then cross-verify with LiveScan.
            </p>
          </div>
          <button
            onClick={startManualReceipt}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--bg-mint)] text-emerald-900 font-bold text-sm"
          >
            <Plus className="w-4 h-4" />
            Enter Bill Manually
          </button>
        </div>

        <div className="grid lg:grid-cols-5 gap-6 items-start w-full min-w-0">
          {/* Left: Upload / Camera */}
          <div className="lg:col-span-2 min-w-0 w-full rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 sm:p-5 shadow-xs space-y-4">
            <h2 className="font-display text-xl font-bold">1. Upload or Capture Bill</h2>

            {cameraOpen ? (
              <div className="space-y-3">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  className="w-full rounded-2xl bg-black aspect-[3/4] object-cover"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={captureReceipt}
                    className="flex-1 py-3 rounded-2xl bg-emerald-900 text-white font-bold text-sm"
                  >
                    Capture Bill
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-4 py-3 rounded-2xl bg-red-100 text-red-700 font-bold text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={startCamera}
                  className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-emerald-900 text-white font-bold text-sm dark:bg-emerald-500 dark:text-emerald-950"
                >
                  <Camera className="w-4 h-4" />
                  Camera
                </button>
                <label className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl border-2 border-dashed border-emerald-400 bg-[var(--bg-mint)]/50 font-bold text-sm cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Image / PDF
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            {selectedFile && (
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] p-3 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="truncate">{selectedFile.name}</span>
                  <button
                    type="button"
                    onClick={clearSelectedFile}
                    className="text-red-600 hover:underline flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" /> Remove
                  </button>
                </div>

                {isPdf ? (
                  <div className="p-6 rounded-xl bg-[var(--bg-card)] border border-[var(--border-soft)] text-center text-xs text-[var(--text-muted)]">
                    <FileText className="w-8 h-8 mx-auto text-emerald-600 mb-1" />
                    PDF Receipt Ready to Process
                  </div>
                ) : (
                  previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Receipt preview"
                      className="w-full max-h-72 object-contain rounded-xl bg-black/5"
                    />
                  )
                )}

                <button
                  type="button"
                  onClick={processReceipt}
                  disabled={processing}
                  className="w-full py-3 rounded-2xl bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 dark:bg-emerald-500 dark:text-emerald-950"
                >
                  {processing && <Loader2 className="w-4 h-4 animate-spin" />}
                  {processing ? "Extracting Receipt..." : "Process Receipt"}
                </button>
              </div>
            )}
          </div>

          {/* Right: Structured Review */}
          <div className="lg:col-span-3 min-w-0 w-full rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 sm:p-5 shadow-xs space-y-4 overflow-hidden">
            <h2 className="font-display text-xl font-bold">2. Review &amp; Verify Totals</h2>

            {error && (
              <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                {error}
              </div>
            )}
            {successMsg && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                {successMsg}
              </div>
            )}

            {!draft ? (
              <div className="rounded-2xl bg-[var(--bg-cream)] border border-dashed border-[var(--border-soft)] p-10 text-center text-sm text-[var(--text-muted)]">
                Upload and process a receipt on the left (or click &ldquo;Enter Bill Manually&rdquo;) to review line items and totals.
              </div>
            ) : (
              <div className="space-y-4">
                {draft.has_total_mismatch && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p>Total Consistency Warning</p>
                      <p className="font-normal mt-0.5">{draft.mismatch_note}</p>
                    </div>
                  </div>
                )}

                <div className="grid sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={draft.store_name}
                    onChange={(e) => setDraft({ ...draft, store_name: e.target.value })}
                    placeholder="Store / Supermarket *"
                    className="px-3.5 py-2.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  />
                  <input
                    type="date"
                    value={draft.purchase_date}
                    onChange={(e) => setDraft({ ...draft, purchase_date: e.target.value })}
                    className="px-3.5 py-2.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  />
                  <input
                    type="text"
                    value={draft.receipt_number || ""}
                    onChange={(e) => setDraft({ ...draft, receipt_number: e.target.value })}
                    placeholder="Receipt # (optional)"
                    className="px-3.5 py-2.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-[var(--text-muted)]">
                      Line Items ({draft.items.length})
                    </span>
                    <button
                      type="button"
                      onClick={addDraftRow}
                      className="text-xs font-bold text-emerald-700 hover:underline flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Item
                    </button>
                  </div>

                  {draft.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)] space-y-2"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateDraftItem(idx, { name: e.target.value })}
                          placeholder="Item name *"
                          className="w-full min-w-0 flex-1 px-3 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] text-sm"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            value={item.category}
                            onChange={(e) => updateDraftItem(idx, { category: e.target.value })}
                            className="px-2.5 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] text-xs min-w-0"
                          >
                            {FOOD_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => removeDraftRow(idx)}
                            aria-label="Remove item"
                            className="p-2 rounded-xl bg-red-50 text-red-600 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={item.quantity}
                          onChange={(e) =>
                            updateDraftItem(idx, { quantity: Number(e.target.value) })
                          }
                          placeholder="Qty"
                          className="px-2.5 py-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]"
                        />
                        <select
                          value={item.unit}
                          onChange={(e) => updateDraftItem(idx, { unit: e.target.value })}
                          className="px-2 py-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]"
                        >
                          {FOOD_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.unit_price}
                          onChange={(e) =>
                            updateDraftItem(idx, { unit_price: Number(e.target.value) })
                          }
                          placeholder="Unit ₹"
                          className="px-2.5 py-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)]"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.total_price}
                          onChange={(e) =>
                            updateDraftItem(idx, { total_price: Number(e.target.value) })
                          }
                          placeholder="Total ₹"
                          className="px-2.5 py-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] font-semibold"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--border-soft)] text-xs">
                  <div>
                    <label className="block font-bold text-[var(--text-muted)] mb-1">
                      Discount (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={draft.discount}
                      onChange={(e) =>
                        setDraft({ ...draft, discount: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-cream)]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[var(--text-muted)] mb-1">
                      Tax / GST (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={draft.tax}
                      onChange={(e) => setDraft({ ...draft, tax: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-cream)]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[var(--text-muted)] mb-1">
                      Bill Total (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={draft.total_amount}
                      onChange={(e) =>
                        setDraft({ ...draft, total_amount: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-cream)] font-bold"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => saveDraftReceipt(false)}
                    disabled={saving}
                    className="flex-1 py-3 rounded-2xl bg-[var(--bg-mint)] text-emerald-900 font-bold text-sm flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Save Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => saveDraftReceipt(true)}
                    disabled={saving}
                    className="flex-1 py-3 rounded-2xl bg-emerald-900 text-white font-bold text-sm flex items-center justify-center gap-2 dark:bg-emerald-500 dark:text-emerald-950"
                  >
                    <ScanLine className="w-4 h-4" />
                    Save &amp; Scan Expiry in LiveScan
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Saved Receipts History */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs space-y-4">
          <h2 className="font-display text-xl font-bold">Saved Receipts</h2>
          {loadingList ? (
            <div className="h-24 rounded-2xl bg-[var(--bg-cream)] animate-pulse" />
          ) : receipts.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">
              No receipts uploaded yet.
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {receipts.map((rec) => (
                <div
                  key={rec.id}
                  className="p-4 rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display font-bold text-base">{rec.store_name}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {rec.purchase_date} • {rec.items_count ?? rec.items?.length ?? 0} item(s)
                      </p>
                    </div>
                    <span className="font-display font-bold text-emerald-800 dark:text-emerald-300">
                      ₹{rec.total_amount.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[var(--border-soft)] text-xs">
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-mint)] text-emerald-900 font-bold capitalize">
                      {rec.status}
                    </span>
                    <button
                      onClick={() => rec.id && handleDeleteReceipt(rec.id)}
                      className="text-red-600 hover:underline flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
