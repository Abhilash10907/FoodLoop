"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Barcode,
  Camera,
  CheckCircle2,
  Loader2,
  QrCode,
  Sparkles,
  StopCircle,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import {
  FOOD_CATEGORIES,
  FOOD_UNITS,
  type BarcodeParseResult,
  type DateType,
  type OcrParseResult,
} from "@/lib/types";

export default function ScanPage() {
  const router = useRouter();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [mode, setMode] = useState<"ocr" | "barcode">("ocr");

  // OCR states
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [scanningOcr, setScanningOcr] = useState(false);
  const [rawOcrText, setRawOcrText] = useState("");
  const [ocrResult, setOcrResult] = useState<OcrParseResult | null>(null);

  // Camera states for OCR
  const ocrVideoRef = useRef<HTMLVideoElement>(null);
  const ocrStreamRef = useRef<MediaStream | null>(null);
  const [ocrCameraOpen, setOcrCameraOpen] = useState(false);

  // Second photo (Product Name / Front Label) states
  const [infoPreviewUrl, setInfoPreviewUrl] = useState<string | null>(null);
  const [infoFile, setInfoFile] = useState<File | null>(null);
  const [scanningInfo, setScanningInfo] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const infoVideoRef = useRef<HTMLVideoElement>(null);
  const infoStreamRef = useRef<MediaStream | null>(null);
  const [infoCameraOpen, setInfoCameraOpen] = useState(false);

  // Barcode states
  const barcodeVideoRef = useRef<HTMLVideoElement>(null);
  const barcodeControlsRef = useRef<{ stop: () => void } | null>(null);
  const [barcodeCameraOpen, setBarcodeCameraOpen] = useState(false);
  const [manualBarcode, setManualBarcode] = useState("");
  const [lookingUpBarcode, setLookingUpBarcode] = useState(false);
  const [barcodeResult, setBarcodeResult] = useState<BarcodeParseResult | null>(null);

  // Confirmation form states
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Other");
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("pcs");
  const [purchaseDate, setPurchaseDate] = useState(todayStr);
  const [expiryDate, setExpiryDate] = useState("");
  const [dateType, setDateType] = useState<DateType>("Expiry");
  const [barcode, setBarcode] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Cleanup cameras on unmount or mode switch
  const stopOcrCamera = () => {
    if (ocrStreamRef.current) {
      ocrStreamRef.current.getTracks().forEach((t) => t.stop());
      ocrStreamRef.current = null;
    }
    setOcrCameraOpen(false);
  };

  const stopInfoCamera = () => {
    if (infoStreamRef.current) {
      infoStreamRef.current.getTracks().forEach((t) => t.stop());
      infoStreamRef.current = null;
    }
    setInfoCameraOpen(false);
  };

  const stopBarcodeCamera = () => {
    if (barcodeControlsRef.current) {
      barcodeControlsRef.current.stop();
      barcodeControlsRef.current = null;
    }
    setBarcodeCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      stopOcrCamera();
      stopInfoCamera();
      stopBarcodeCamera();
    };
  }, []);

  const switchMode = (next: "ocr" | "barcode") => {
    stopOcrCamera();
    stopInfoCamera();
    stopBarcodeCamera();
    setError(null);
    setMode(next);
  };

  // Start rear camera for label photo
  const startOcrCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      ocrStreamRef.current = stream;
      setOcrCameraOpen(true);
      setTimeout(() => {
        if (ocrVideoRef.current) {
          ocrVideoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setError(
        "Could not access camera. Please allow camera permission or upload an existing photo below."
      );
    }
  };

  const captureOcrFrame = () => {
    if (!ocrVideoRef.current) return;
    const video = ocrVideoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], "label-capture.jpg", { type: "image/jpeg" });
      setSelectedFile(file);
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
      stopOcrCamera();
      runOcrOnImage(url, file);
    }, "image/jpeg", 0.92);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    runOcrOnImage(url, file);
  };

  const startInfoCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      infoStreamRef.current = stream;
      setInfoCameraOpen(true);
      setTimeout(() => {
        if (infoVideoRef.current) {
          infoVideoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setError("Could not access camera for product info photo. Try uploading a photo instead.");
    }
  };

  const captureInfoFrame = () => {
    if (!infoVideoRef.current) return;
    const video = infoVideoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], "product-info.jpg", { type: "image/jpeg" });
      setInfoFile(file);
      const url = URL.createObjectURL(blob);
      setInfoPreviewUrl(url);
      stopInfoCamera();
      runOcrOnInfoImage(url);
    }, "image/jpeg", 0.92);
  };

  const handleInfoFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInfoFile(file);
    const url = URL.createObjectURL(file);
    setInfoPreviewUrl(url);
    runOcrOnInfoImage(url);
  };

  const runOcrOnInfoImage = async (imageSource: string) => {
    setScanningInfo(true);
    setInfoMessage(null);
    try {
      // Check if Photo 2 contains a barcode first so we don't OCR barcode bars as gibberish
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        const barcodeHit = await reader.decodeFromImageUrl(imageSource);
        if (barcodeHit) {
          const code = barcodeHit.getText();
          setManualBarcode(code);
          await handleBarcodeLookup(code);
          setInfoMessage(`Detected barcode (${code}) in Photo 2 and looked up product info.`);
          return;
        }
      } catch {
        // No barcode in Photo 2, proceed with OCR
      }

      const enhancedUrl = await preprocessImageForOcr(imageSource);
      const Tesseract = (await import("tesseract.js")).default;
      const result = await Tesseract.recognize(enhancedUrl, "eng");
      const text = result.data.text || "";
      const parsed = await api.scan.parseOcrText(text);
      const updates: string[] = [];
      if (parsed.product_name && !name) {
        setName(parsed.product_name);
        updates.push(`Name: "${parsed.product_name}"`);
      } else if (parsed.product_name) {
        setName(parsed.product_name);
        updates.push(`Name: "${parsed.product_name}"`);
      }
      if (parsed.quantity) {
        setQuantity(String(parsed.quantity));
        updates.push(`Qty: ${parsed.quantity}`);
      }
      if (parsed.unit && FOOD_UNITS.includes(parsed.unit as (typeof FOOD_UNITS)[number])) {
        setUnit(parsed.unit);
      }
      if (parsed.expiry_date && !parsed.needs_manual_expiry && !expiryDate) {
        setExpiryDate(parsed.expiry_date);
        if (parsed.date_type) setDateType(parsed.date_type);
        updates.push(`Expiry: ${parsed.expiry_date}`);
      }
      setInfoMessage(
        updates.length > 0
          ? `Extracted from Photo 2 — ${updates.join(" • ")}`
          : "Photo 2 scanned, but no clear product name or weight was detected. You can type it on the right."
      );
    } catch {
      setInfoMessage("Could not read text from Photo 2.");
    } finally {
      setScanningInfo(false);
    }
  };

  const preprocessImageForOcr = (imageSource: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const targetWidth = Math.max(img.width, Math.min(1600, img.width * 2));
        const scale = targetWidth / img.width;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(imageSource);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const src = imageData.data;

        // 1. Convert to grayscale with gentle contrast (1.3x)
        const gray = new Float32Array(w * h);
        const contrast = 1.3;
        const intercept = 128 * (1 - contrast);
        for (let i = 0; i < w * h; i++) {
          const idx = i * 4;
          const lum = 0.299 * src[idx] + 0.587 * src[idx + 1] + 0.114 * src[idx + 2];
          gray[i] = Math.max(0, Math.min(255, lum * contrast + intercept));
        }

        // 2. Apply 3x3 sharpening kernel [0, -1, 0, -1, 5, -1, 0, -1, 0] to crisp up slightly blurry text
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const p = y * w + x;
            const sharp =
              5 * gray[p] -
              gray[p - 1] -
              gray[p + 1] -
              gray[p - w] -
              gray[p + w];
            const val = Math.max(0, Math.min(255, sharp));
            const idx = p * 4;
            src[idx] = val;
            src[idx + 1] = val;
            src[idx + 2] = val;
          }
        }

        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = () => resolve(imageSource);
      img.src = imageSource;
    });
  };

  const runOcrOnImage = async (imageSource: string, file?: File) => {
    setScanningOcr(true);
    setOcrProgress(0);
    setError(null);
    setOcrResult(null);

    try {
      // Also check if a barcode is visible in the label photo
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        const barcodeHit = await reader.decodeFromImageUrl(imageSource);
        if (barcodeHit) {
          handleBarcodeLookup(barcodeHit.getText());
        }
      } catch {
        // No barcode in photo, continue with OCR
      }

      const enhancedUrl = await preprocessImageForOcr(imageSource);
      const Tesseract = (await import("tesseract.js")).default;
      const result = await Tesseract.recognize(enhancedUrl, "eng", {
        logger: (m) => {
          if (m.status === "recognizing text" && typeof m.progress === "number") {
            setOcrProgress(Math.round(m.progress * 70));
          }
        },
      });
      let text = result.data.text || "";
      let parsed = await api.scan.parseOcrText(text);

      // 2-pass fallback: if enhanced grayscale missed the expiry date, retry on original image
      if (!parsed.expiry_date || parsed.needs_manual_expiry) {
        const fallbackResult = await Tesseract.recognize(imageSource, "eng", {
          logger: (m) => {
            if (m.status === "recognizing text" && typeof m.progress === "number") {
              setOcrProgress(70 + Math.round(m.progress * 30));
            }
          },
        });
        const fallbackText = fallbackResult.data.text || "";
        const fallbackParsed = await api.scan.parseOcrText(fallbackText);
        if (
          fallbackParsed.expiry_date &&
          (!parsed.expiry_date ||
            (parsed.needs_manual_expiry && !fallbackParsed.needs_manual_expiry))
        ) {
          text = `${text}\n--- Pass 2 ---\n${fallbackText}`;
          parsed = fallbackParsed;
        }
      }

      // 3-pass optional AI Vision fallback for blurry labels when GEMINI_API_KEY is configured
      if ((!parsed.expiry_date || parsed.needs_manual_expiry) && file) {
        try {
          const visionParsed = await api.scan.visionScan(file);
          if (visionParsed.expiry_date) {
            parsed = visionParsed;
          }
        } catch {
          // GEMINI_API_KEY not configured or unavailable; keep OCR result
        }
      }

      setOcrProgress(100);
      setRawOcrText(text);
      setOcrResult(parsed);

      if (parsed.product_name && !name) setName(parsed.product_name);
      if (parsed.quantity) setQuantity(String(parsed.quantity));
      if (parsed.unit && FOOD_UNITS.includes(parsed.unit as (typeof FOOD_UNITS)[number])) {
        setUnit(parsed.unit);
      }
      if (parsed.date_type) setDateType(parsed.date_type);
      // Only prefill expiryDate if confident; never auto-save uncertain dates
      if (parsed.expiry_date && !parsed.needs_manual_expiry) {
        setExpiryDate(parsed.expiry_date);
      } else {
        setExpiryDate("");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "OCR scanning failed. Please enter details manually."
      );
    } finally {
      setScanningOcr(false);
    }
  };

  const handleBarcodeLookup = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    setError(null);
    setLookingUpBarcode(true);
    try {
      const res = await api.scan.parseBarcode(trimmed);
      setBarcodeResult(res);
      setBarcode(res.gtin || res.raw_code);
      if (res.product_name) setName(res.product_name);
      if (
        res.category &&
        FOOD_CATEGORIES.includes(res.category as (typeof FOOD_CATEGORIES)[number])
      ) {
        setCategory(res.category);
      }
      if (res.quantity) setQuantity(String(res.quantity));
      if (res.unit && FOOD_UNITS.includes(res.unit as (typeof FOOD_UNITS)[number])) {
        setUnit(res.unit);
      }
      if (res.has_expiry && res.expiry_date) {
        setExpiryDate(res.expiry_date);
        if (res.date_type) setDateType(res.date_type);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Barcode parsing failed.");
    } finally {
      setLookingUpBarcode(false);
    }
  };

  const handleBarcodeImageSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setBarcodeResult(null);
    const url = URL.createObjectURL(file);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(url);
      const text = result.getText();
      setManualBarcode(text);
      await handleBarcodeLookup(text);
    } catch {
      setError(
        "Could not detect a barcode in that photo. Try a clearer, well-lit close-up or enter the barcode manually."
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const startBarcodeCamera = async () => {
    setError(null);
    setBarcodeResult(null);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      setBarcodeCameraOpen(true);
      setTimeout(async () => {
        if (!barcodeVideoRef.current) return;
        try {
          const controls = await reader.decodeFromConstraints(
            { video: { facingMode: "environment" } },
            barcodeVideoRef.current,
            (result) => {
              if (result) {
                const text = result.getText();
                stopBarcodeCamera();
                setManualBarcode(text);
                handleBarcodeLookup(text);
              }
            }
          );
          barcodeControlsRef.current = controls;
        } catch {
          stopBarcodeCamera();
          setError(
            "Unable to start barcode camera. Try entering the barcode manually below."
          );
        }
      }, 60);
    } catch {
      setError("Camera unavailable on this device.");
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSuccessMsg(null);

    const qtyNum = parseFloat(quantity);
    if (!name.trim()) {
      setError("Please enter the product name.");
      return;
    }
    if (!expiryDate) {
      setError("Please enter or verify the expiry date before saving.");
      return;
    }
    if (expiryDate < purchaseDate) {
      setError("Expiry date cannot precede purchase date.");
      return;
    }
    if (isNaN(qtyNum) || qtyNum <= 0) {
      setError("Quantity must be positive.");
      return;
    }

    setSaving(true);
    try {
      let uploadedPath: string | null = null;
      const fileToUpload = infoFile || selectedFile;
      if (fileToUpload) {
        try {
          const up = await api.scan.uploadImage(fileToUpload);
          uploadedPath = up.image_path;
        } catch {
          // Non-blocking if image upload fails
        }
      }

      await api.items.create({
        name: name.trim(),
        category,
        quantity: qtyNum,
        unit,
        purchase_date: purchaseDate,
        expiry_date: expiryDate,
        date_type: dateType,
        barcode: barcode.trim() || null,
        image_path: uploadedPath,
      });

      setSuccessMsg(`Saved "${name.trim()}" to your pantry!`);
      setTimeout(() => router.push("/inventory"), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save food item.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
            Smart Food Scanner
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Photograph a product label to extract expiry dates with OCR, or scan a barcode/QR code.
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-3 p-1.5 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)]">
          <button
            onClick={() => switchMode("ocr")}
            className={`flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-sm font-bold transition-all ${
              mode === "ocr"
                ? "bg-emerald-900 text-white shadow-sm dark:bg-emerald-500 dark:text-emerald-950"
                : "text-[var(--text-muted)] hover:bg-[var(--bg-mint)]/50"
            }`}
          >
            <Camera className="w-4 h-4" />
            Photo Label (OCR)
          </button>
          <button
            onClick={() => switchMode("barcode")}
            className={`flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-sm font-bold transition-all ${
              mode === "barcode"
                ? "bg-emerald-900 text-white shadow-sm dark:bg-emerald-500 dark:text-emerald-950"
                : "text-[var(--text-muted)] hover:bg-[var(--bg-mint)]/50"
            }`}
          >
            <Barcode className="w-4 h-4" />
            Barcode / QR
          </button>
        </div>

        <div className="grid lg:grid-cols-2 gap-6 items-start">
          {/* Left Panel: Scanner Input */}
          <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs space-y-4">
            {mode === "ocr" ? (
              <>
                <h2 className="font-display text-xl font-bold flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-emerald-600" />
                  1. Capture or Upload Label
                </h2>

                {ocrCameraOpen ? (
                  <div className="space-y-3">
                    <video
                      ref={ocrVideoRef}
                      autoPlay
                      playsInline
                      className="w-full rounded-2xl bg-black aspect-video object-cover"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={captureOcrFrame}
                        className="flex-1 py-3 rounded-2xl bg-emerald-900 text-white font-bold text-sm"
                      >
                        Capture Photo
                      </button>
                      <button
                        type="button"
                        onClick={stopOcrCamera}
                        className="px-4 py-3 rounded-2xl bg-red-100 text-red-700 font-bold text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={startOcrCamera}
                      className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm transition-colors dark:bg-emerald-500 dark:text-emerald-950"
                    >
                      <Camera className="w-4 h-4" />
                      Open Camera
                    </button>

                    <label className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl border-2 border-dashed border-emerald-400 bg-[var(--bg-mint)]/50 hover:bg-[var(--bg-mint)] font-bold text-sm cursor-pointer transition-colors">
                      <Upload className="w-4 h-4" />
                      Upload Photo
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleFileSelect}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}

                {previewUrl && (
                  <div className="rounded-2xl overflow-hidden border border-[var(--border-soft)] bg-black/5">
                    <img
                      src={previewUrl}
                      alt="Product label preview"
                      className="w-full max-h-60 object-contain mx-auto"
                    />
                  </div>
                )}

                {scanningOcr && (
                  <div className="p-4 rounded-2xl bg-[var(--bg-mint)]/60 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                        Reading label text with Tesseract OCR...
                      </span>
                      <span>{ocrProgress}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-emerald-200 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all"
                        style={{ width: `${ocrProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {ocrResult && (
                  <div
                    className={`p-4 rounded-2xl border text-xs space-y-1.5 ${
                      ocrResult.needs_manual_expiry
                        ? "bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                        : "bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                    }`}
                  >
                    <p className="font-bold flex items-center gap-1.5">
                      {ocrResult.needs_manual_expiry ? (
                        <AlertCircle className="w-4 h-4 text-amber-600" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      )}
                      {ocrResult.message}
                    </p>
                    {ocrResult.mfg_date && (
                      <p>Detected Manufacturing Date (ignored as expiry): {ocrResult.mfg_date}</p>
                    )}
                    {rawOcrText && (
                      <details className="pt-1">
                        <summary className="cursor-pointer font-semibold opacity-80">
                          View Raw OCR Text
                        </summary>
                        <pre className="mt-1 whitespace-pre-wrap text-[11px] opacity-75 bg-black/5 p-2 rounded-xl">
                          {rawOcrText}
                        </pre>
                      </details>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <h2 className="font-display text-xl font-bold flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-emerald-600" />
                  1. Scan Barcode or QR Code
                </h2>

                {barcodeCameraOpen ? (
                  <div className="space-y-3">
                    <video
                      ref={barcodeVideoRef}
                      className="w-full rounded-2xl bg-black aspect-video object-cover"
                    />
                    <button
                      type="button"
                      onClick={stopBarcodeCamera}
                      className="w-full py-3 rounded-2xl bg-red-100 text-red-700 font-bold text-sm flex items-center justify-center gap-2"
                    >
                      <StopCircle className="w-4 h-4" />
                      Stop Camera
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={startBarcodeCamera}
                      className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm dark:bg-emerald-500 dark:text-emerald-950"
                    >
                      <Camera className="w-4 h-4" />
                      Open Camera
                    </button>
                    <label className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl border-2 border-dashed border-emerald-400 bg-[var(--bg-mint)]/50 hover:bg-[var(--bg-mint)] font-bold text-sm cursor-pointer transition-colors">
                      <Upload className="w-4 h-4" />
                      Upload Barcode
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleBarcodeImageSelect}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}

                {lookingUpBarcode && (
                  <div className="p-3 rounded-2xl bg-[var(--bg-mint)]/60 flex items-center gap-2 text-xs font-bold">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                    Looking up product details for barcode...
                  </div>
                )}

                <div className="pt-2 border-t border-[var(--border-soft)]">
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                    Or Enter Barcode / GS1 String Manually
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={manualBarcode}
                      onChange={(e) => setManualBarcode(e.target.value)}
                      placeholder="e.g., 8901234567890 or (01)...(17)261231"
                      className="flex-1 px-4 py-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => handleBarcodeLookup(manualBarcode)}
                      className="px-4 py-2.5 rounded-2xl bg-[var(--bg-mint)] text-emerald-900 font-bold text-sm"
                    >
                      Parse
                    </button>
                  </div>
                </div>

                {barcodeResult && (
                  <div
                    className={`p-4 rounded-2xl border text-xs space-y-2 ${
                      barcodeResult.has_expiry
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : "bg-amber-50 border-amber-300 text-amber-900"
                    }`}
                  >
                    <p className="font-bold">
                      Format: {barcodeResult.format} {barcodeResult.gtin ? `• GTIN: ${barcodeResult.gtin}` : ""}
                    </p>
                    <p>{barcodeResult.message}</p>
                    {!barcodeResult.has_expiry && (
                      <button
                        type="button"
                        onClick={() => switchMode("ocr")}
                        className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-200 text-amber-950 font-bold"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Photograph Product Label Instead
                      </button>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Second Photo: Front / Product Info (Available in both modes) */}
            <div className="pt-4 border-t border-[var(--border-soft)] space-y-3">
              <div>
                <h3 className="font-display text-base font-bold">
                  + Optional Photo 2: Product Name / Front Label
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  If the product name or weight is on a different side of the package, snap or upload it here to auto-fill details.
                </p>
              </div>

              {infoCameraOpen ? (
                <div className="space-y-2">
                  <video
                    ref={infoVideoRef}
                    autoPlay
                    playsInline
                    className="w-full rounded-2xl bg-black aspect-video object-cover"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={captureInfoFrame}
                      className="flex-1 py-2.5 rounded-2xl bg-emerald-900 text-white font-bold text-xs"
                    >
                      Capture Product Photo
                    </button>
                    <button
                      type="button"
                      onClick={stopInfoCamera}
                      className="px-4 py-2.5 rounded-2xl bg-red-100 text-red-700 font-bold text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={startInfoCamera}
                    className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-[var(--bg-mint)] hover:bg-emerald-200 text-emerald-900 font-bold text-xs"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Camera (Photo 2)
                  </button>
                  <label className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl border border-dashed border-emerald-400 bg-[var(--bg-cream)] hover:bg-[var(--bg-mint)]/50 font-bold text-xs cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Upload (Photo 2)
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleInfoFileSelect}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              {infoPreviewUrl && (
                <div className="rounded-2xl overflow-hidden border border-[var(--border-soft)] bg-black/5">
                  <img
                    src={infoPreviewUrl}
                    alt="Product info photo preview"
                    className="w-full max-h-40 object-contain mx-auto"
                  />
                </div>
              )}

              {scanningInfo && (
                <div className="p-3 rounded-2xl bg-[var(--bg-mint)]/60 flex items-center gap-2 text-xs font-bold">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  Reading product info from Photo 2...
                </div>
              )}

              {infoMessage && (
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 rounded-2xl">
                  {infoMessage}
                </p>
              )}
            </div>
          </div>

          {/* Right Panel: Confirmation Form */}
          <form
            onSubmit={handleSaveItem}
            className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-xs space-y-4"
          >
            <h2 className="font-display text-xl font-bold">
              2. Confirm &amp; Save Details
            </h2>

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

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Food Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Whole Wheat Bread"
                className="w-full px-4 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                >
                  {FOOD_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Date Type
                </label>
                <select
                  value={dateType}
                  onChange={(e) => setDateType(e.target.value as DateType)}
                  className="w-full px-3 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                >
                  <option value="Expiry">Expiry</option>
                  <option value="Use By">Use By</option>
                  <option value="Best Before">Best Before</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Quantity *
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Unit
                </label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full px-3 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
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
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Purchase Date *
                </label>
                <input
                  type="date"
                  required
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full px-3 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Expiry Date *
                </label>
                <input
                  type="date"
                  required
                  min={purchaseDate}
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className={`w-full px-3 py-3 rounded-2xl border text-sm ${
                    !expiryDate
                      ? "border-amber-400 bg-amber-50/40 dark:bg-amber-950/20"
                      : "border-[var(--border-soft)] bg-[var(--bg-cream)]"
                  }`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Barcode / GTIN
              </label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Optional"
                className="w-full px-4 py-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-cream)] text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3.5 rounded-2xl bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm shadow-md disabled:opacity-60 flex items-center justify-center gap-2 dark:bg-emerald-500 dark:text-emerald-950"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Confirm &amp; Save to Inventory
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
