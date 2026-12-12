"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  CopyPlus,
  Flashlight,
  Loader2,
  Pause,
  Play,
  Plus,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Sparkles,
  Square,
  SwitchCamera,
  Trash2,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import {
  computeDetectionStatus,
  createBatchClone,
  EXPIRY_NOT_VISIBLE_MSG,
  mergeDetection,
  shouldSkipByCooldown,
  type DetectionStatus,
  type LiveDetection,
} from "@/lib/livescanEngine";
import { FOOD_CATEGORIES, FOOD_UNITS, type DateType } from "@/lib/types";

export default function LiveScanPage() {
  const router = useRouter();
  const todayStr = new Date().toISOString().slice(0, 10);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSigRef = useRef<Uint8Array | null>(null);
  const staticSkipRef = useRef(0);
  const sheetInputRef = useRef<HTMLInputElement | null>(null);
  const ocrWorkerRef = useRef<{ recognize: (img: string | HTMLCanvasElement) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> } | null>(null);
  const processingFrameRef = useRef(false);
  const cooldownRef = useRef<Map<string, number>>(new Map());
  const detectionsRef = useRef<LiveDetection[]>([]);
  const activeTargetIdRef = useRef<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [paused, setPaused] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [scanStateLabel, setScanStateLabel] = useState("Ready to start LiveScan");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [visionConfigured, setVisionConfigured] = useState(false);
  const [aiAssistEnabled, setAiAssistEnabled] = useState(true);

  const [detections, setDetections] = useState<LiveDetection[]>([]);
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [uploadingSheet, setUploadingSheet] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const setActiveTarget = useCallback((id: string | null) => {
    activeTargetIdRef.current = id;
    setActiveTargetId(id);
  }, []);

  useEffect(() => {
    detectionsRef.current = detections;
  }, [detections]);

  useEffect(() => {
    api.scan
      .visionStatus()
      .then((res) => setVisionConfigured(res.vision_configured))
      .catch(() => {});
  }, []);

  const getOcrWorker = useCallback(async () => {
    if (ocrWorkerRef.current) return ocrWorkerRef.current;
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng");
    ocrWorkerRef.current = worker;
    return worker;
  }, []);

  const stopCamera = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ocrWorkerRef.current) {
      ocrWorkerRef.current.terminate().catch(() => {});
      ocrWorkerRef.current = null;
    }
    setCameraActive(false);
    setPaused(false);
    setTorchOn(false);
    setTorchSupported(false);
    setScanStateLabel("Scanner stopped");
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const computeSignature = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number
  ): Uint8Array => {
    const sigCanvas = document.createElement("canvas");
    sigCanvas.width = 24;
    sigCanvas.height = 24;
    const sCtx = sigCanvas.getContext("2d");
    if (!sCtx) return new Uint8Array(0);
    sCtx.drawImage(ctx.canvas, 0, 0, w, h, 0, 0, 24, 24);
    const data = sCtx.getImageData(0, 0, 24, 24).data;
    const gray = new Uint8Array(24 * 24);
    for (let i = 0; i < 24 * 24; i++) {
      gray[i] = Math.round(
        0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]
      );
    }
    return gray;
  };

  const frameDiff = (a: Uint8Array, b: Uint8Array): number => {
    if (a.length !== b.length || a.length === 0) return 999;
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      sum += Math.abs(a[i] - b[i]);
    }
    return sum / a.length;
  };

  // Cross-verify detections against pending receipts whenever detections change
  useEffect(() => {
    if (detections.length === 0) return;
    const unlinked = detections.filter(
      (d) => !d.receipt_match && (d.name || d.barcode)
    );
    if (unlinked.length === 0) return;

    api.receipts
      .matchCandidates(
        unlinked.map((d) => ({
          id: d.id,
          name: d.name,
          brand: d.brand,
          barcode: d.barcode,
        }))
      )
      .then((res) => {
        const map = new Map(res.matches.map((m) => [m.detection_id, m]));
        setDetections((prev) =>
          prev.map((d) => {
            const m = map.get(d.id);
            if (!m || !m.matched_receipt_item) return d;
            const rItem = m.matched_receipt_item;
            const nextName = d.name || rItem.name;
            const nextConf =
              d.name_confidence === "high" ? "high" : "medium";
            return {
              ...d,
              name: nextName,
              name_confidence: nextConf,
              brand: d.brand || rItem.brand || "",
              category: d.category !== "Other" ? d.category : rItem.category,
              quantity: rItem.quantity,
              unit: rItem.unit,
              purchase_price: String(rItem.total_price),
              receipt_match: m,
              status: computeDetectionStatus(nextName, nextConf, d.expiry_date),
              field_sources: {
                ...d.field_sources,
                name: d.barcode ? "Receipt + Barcode" : "Receipt + Label",
                purchase_price: "Receipt",
                quantity: "Receipt",
              },
            };
          })
        );
      })
      .catch(() => {});
  }, [detections]);

  const decodeBarcodeFromCanvas = async (
    canvas: HTMLCanvasElement
  ): Promise<string> => {
    // 1. Try native browser BarcodeDetector first (very reliable for Code 128, EAN-13, QR)
    try {
      const BD = (
        window as unknown as {
          BarcodeDetector?: new (opts?: { formats?: string[] }) => {
            detect: (src: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
          };
        }
      ).BarcodeDetector;
      if (BD) {
        const detector = new BD({
          formats: ["code_128", "ean_13", "ean_8", "upc_a", "upc_e", "qr_code", "code_39"],
        });
        const hits = await detector.detect(canvas);
        const val = hits?.find((h) => h.rawValue?.trim())?.rawValue?.trim();
        if (val) return val;
      }
    } catch {
      // Fallback to ZXing
    }

    // 2. ZXing multi-pass (full frame -> center horizontal band -> contrast PNG)
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      try {
        const hit = reader.decodeFromCanvas(canvas);
        if (hit?.getText()) return hit.getText().trim();
      } catch {
        // Try center horizontal crop where user holds barcode
        const cw = Math.round(canvas.width * 0.78);
        const ch = Math.round(canvas.height * 0.55);
        const crop = document.createElement("canvas");
        crop.width = cw;
        crop.height = ch;
        const cctx = crop.getContext("2d");
        if (cctx) {
          cctx.drawImage(
            canvas,
            Math.round((canvas.width - cw) / 2),
            Math.round((canvas.height - ch) / 2),
            cw,
            ch,
            0,
            0,
            cw,
            ch
          );
          try {
            const hitCrop = reader.decodeFromCanvas(crop);
            if (hitCrop?.getText()) return hitCrop.getText().trim();
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }
    return "";
  };

  const buildHighContrastOcrCanvas = (
    srcCanvas: HTMLCanvasElement
  ): HTMLCanvasElement => {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const octx = out.getContext("2d");
    if (!octx) return srcCanvas;
    octx.drawImage(srcCanvas, 0, 0);
    const img = octx.getImageData(0, 0, w, h);
    const px = img.data;
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      // Clean linear contrast stretch: turns brown/green-on-cream text into crisp dark-on-white without edge ringing
      const stretched = Math.max(0, Math.min(255, Math.round((lum - 55) * 1.45)));
      px[i] = stretched;
      px[i + 1] = stretched;
      px[i + 2] = stretched;
    }
    octx.putImageData(img, 0, 0);
    return out;
  };

  const analyzeCurrentFrame = useCallback(async () => {
    if (!videoRef.current || processingFrameRef.current || paused) return;
    const video = videoRef.current;
    if (video.readyState < 2 || !video.videoWidth) return;

    processingFrameRef.current = true;
    try {
      const scale = Math.min(1, 1080 / video.videoWidth);
      const w = Math.round(video.videoWidth * scale);
      const h = Math.round(video.videoHeight * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, w, h);

      // Detect scene changes: if camera moved significantly elsewhere, shift target to new product
      const sig = computeSignature(ctx, w, h);
      const diff = lastSigRef.current ? frameDiff(lastSigRef.current, sig) : 999;
      if (diff >= 18) {
        setActiveTarget(null);
      }
      if (diff < 1.8 && staticSkipRef.current < 1) {
        staticSkipRef.current += 1;
        return;
      }
      staticSkipRef.current = 0;
      lastSigRef.current = sig;

      setScanStateLabel("Scanning...");
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.85)
      );
      const snapFile = blob
        ? new File([blob], `livescan-${Date.now()}.jpg`, { type: "image/jpeg" })
        : null;

      let foundCode = "";
      let barcodeMeta: Record<string, unknown> = {};
      let barcodeSkippedByCooldown = false;

      // 1. Barcode / QR scan on frame (Code 128, EAN-13, UPC-A, GS1, QR)
      foundCode = await decodeBarcodeFromCanvas(canvas);
      if (foundCode) {
        const existingForBarcode = detectionsRef.current.find(
          (d) => d.barcode === foundCode
        );
        const needsEnrich = Boolean(
          existingForBarcode &&
            (!existingForBarcode.name || !existingForBarcode.expiry_date)
        );

        if (
          shouldSkipByCooldown(
            cooldownRef.current,
            `bc:${foundCode}`,
            Date.now(),
            5000,
            needsEnrich
          )
        ) {
          barcodeSkippedByCooldown = true;
          if (!needsEnrich) {
            setScanStateLabel(`Already scanned (${existingForBarcode?.name || foundCode})`);
            return;
          }
        } else {
          setScanStateLabel(`Barcode detected: ${foundCode}`);
          const bRes = await api.scan.parseBarcode(foundCode);
          barcodeMeta = {
            barcode: bRes.gtin || bRes.raw_code,
            name: bRes.product_name || "",
            name_confidence: bRes.name_confidence || (bRes.product_name ? "high" : "none"),
            brand: bRes.brand || "",
            category: bRes.category || "Other",
            quantity: bRes.quantity || 1,
            unit: bRes.unit || "pcs",
            mfg_date: bRes.mfg_date || "",
            expiry_date: bRes.expiry_date || "",
            date_type: bRes.date_type || "Expiry",
            confidence_note: bRes.expiry_date ? bRes.message : EXPIRY_NOT_VISIBLE_MSG,
            field_sources: {
              ...(bRes.product_name ? { name: "Barcode" } : {}),
              ...(bRes.expiry_date ? { expiry_date: "GS1 Barcode" } : {}),
            },
          };
        }
      }

      // 2. Fast persistent Tesseract OCR pass with non-destructive contrast boost for colored EXP boxes
      let parsedOcr = null;
      if (!(barcodeMeta.name && barcodeMeta.expiry_date)) {
        const worker = await getOcrWorker();
        const ocrCanvas = buildHighContrastOcrCanvas(canvas);
        const ocrRes = await worker.recognize(ocrCanvas);
        const rawText = ocrRes.data.text || "";
        if (rawText.trim().length >= 4) {
          parsedOcr = await api.scan.parseOcrText(rawText);
        }
      }

      // 3. Selective Gemini Vision fallback if EITHER expiry is missing/uncertain OR name is missing/low-confidence
      const ocrNeedsExpiry = (!parsedOcr || parsedOcr.needs_manual_expiry) && !barcodeMeta.expiry_date;
      const ocrNeedsName =
        !barcodeMeta.name &&
        (!parsedOcr ||
          !parsedOcr.product_name ||
          parsedOcr.name_confidence === "low" ||
          parsedOcr.name_confidence === "none");

      if (
        visionConfigured &&
        aiAssistEnabled &&
        snapFile &&
        (ocrNeedsExpiry || ocrNeedsName)
      ) {
        if (
          !shouldSkipByCooldown(
            cooldownRef.current,
            "gemini_vision",
            Date.now(),
            3500,
            false
          )
        ) {
          try {
            setScanStateLabel("Reading label with AI Vision...");
            const vRes = await api.scan.visionScan(snapFile);
            if (vRes.expiry_date || vRes.product_name) {
              parsedOcr = {
                ...(parsedOcr || vRes),
                product_name: vRes.product_name || parsedOcr?.product_name || "",
                name_confidence: vRes.product_name
                  ? "high"
                  : parsedOcr?.name_confidence || "none",
                mfg_date: vRes.mfg_date || parsedOcr?.mfg_date || null,
                expiry_date: vRes.expiry_date || parsedOcr?.expiry_date || null,
                date_type: vRes.expiry_date
                  ? vRes.date_type
                  : parsedOcr?.date_type || "Expiry",
                needs_manual_expiry: vRes.expiry_date
                  ? false
                  : parsedOcr?.needs_manual_expiry ?? true,
                message: vRes.expiry_date
                  ? vRes.message
                  : parsedOcr?.message || vRes.message,
              };
            }
          } catch {
            // Quota or network fallback cleanly ignored
          }
        }
      }

      const hasUsefulBarcode = Boolean(foundCode) && !barcodeSkippedByCooldown;
      const hasUsefulOcr = Boolean(
        parsedOcr &&
          (parsedOcr.expiry_date ||
            (parsedOcr.product_name && parsedOcr.name_confidence !== "low") ||
            parsedOcr.mfg_date ||
            (parsedOcr.candidate_dates && parsedOcr.candidate_dates.length > 0))
      );

      if (hasUsefulBarcode || hasUsefulOcr) {
        const bcName = (barcodeMeta.name as string) || "";
        const bcNameConf = (barcodeMeta.name_confidence as "high" | "none") || "none";
        const mergedName = bcName || parsedOcr?.product_name || "";
        const mergedNameConf = bcName
          ? bcNameConf
          : parsedOcr?.name_confidence || "low";

        const bcExp = (barcodeMeta.expiry_date as string) || "";
        const mergedExp =
          bcExp ||
          (parsedOcr && !parsedOcr.needs_manual_expiry
            ? parsedOcr.expiry_date || ""
            : "");
        const mergedMfg =
          (barcodeMeta.mfg_date as string) || parsedOcr?.mfg_date || "";

        // If a brand new barcode was detected while previous active product was already identified,
        // unlock activeTargetIdRef so the new product gets its own card.
        const prevActive = detectionsRef.current.find(
          (d) => d.id === activeTargetIdRef.current
        );
        if (
          prevActive &&
          prevActive.status === "identified" &&
          foundCode &&
          prevActive.barcode !== foundCode
        ) {
          setActiveTarget(null);
        }

        let updatedTarget: LiveDetection | undefined;
        setDetections((prev) => {
          const { list, matchedId } = mergeDetection(prev, {
            barcode: (barcodeMeta.barcode as string) || foundCode || "",
            name: mergedName,
            name_confidence: mergedNameConf,
            brand: (barcodeMeta.brand as string) || "",
            category: (barcodeMeta.category as string) || "Other",
            quantity:
              (barcodeMeta.quantity as number) || parsedOcr?.quantity || 1,
            unit: (barcodeMeta.unit as string) || parsedOcr?.unit || "pcs",
            mfg_date: mergedMfg,
            expiry_date: mergedExp,
            date_type:
              (barcodeMeta.date_type as DateType) ||
              parsedOcr?.date_type ||
              "Expiry",
            candidate_dates: parsedOcr?.candidate_dates || [],
            confidence_note: !mergedExp
              ? parsedOcr?.candidate_dates &&
                parsedOcr.candidate_dates.length >= 2
                ? "Multiple dates detected without clear labels. Please confirm which date is the expiry date."
                : EXPIRY_NOT_VISIBLE_MSG
              : parsedOcr?.message || (barcodeMeta.confidence_note as string),
            field_sources: {
              ...((barcodeMeta.field_sources as Record<string, string>) || {}),
              ...(mergedExp && !bcExp ? { expiry_date: "Product label" } : {}),
              ...(mergedMfg ? { mfg_date: "Product label" } : {}),
            },
            snapshotFile: snapFile,
            active_target_id: activeTargetIdRef.current,
          });
          setActiveTarget(matchedId);
          updatedTarget = list.find((d) => d.id === matchedId);
          return list;
        });

        const finalName = updatedTarget?.name || (mergedNameConf !== "low" ? mergedName : "");
        const finalExp = updatedTarget?.expiry_date || mergedExp;
        if (finalName && finalExp) {
          setScanStateLabel(`✓ Ready: ${finalName} (Exp: ${finalExp}) — Move to next product!`);
        } else if (finalName && !finalExp) {
          setScanStateLabel(`Got "${finalName}" — turn package to show EXP / Use By date`);
        } else if (!finalName && finalExp) {
          setScanStateLabel(`Got expiry (${finalExp}) — show front label or barcode for product name`);
        } else {
          setScanStateLabel("Waiting for product name & expiry date...");
        }
      } else {
        setScanStateLabel("Waiting for product name & expiry date — hold label steady...");
      }
    } finally {
      processingFrameRef.current = false;
    }
  }, [paused, visionConfigured, aiAssistEnabled, setActiveTarget, getOcrWorker]);

  const startCamera = async (targetFacing: "environment" | "user" = facingMode) => {
    stopCamera();
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: targetFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setPaused(false);
      setScanStateLabel("Warming up scanner...");
      getOcrWorker().catch(() => {});

      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities?.() as MediaTrackCapabilities & {
        torch?: boolean;
      };
      setTorchSupported(Boolean(caps?.torch));

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);

      timerRef.current = setInterval(() => {
        analyzeCurrentFrame();
      }, 850);
    } catch {
      setCameraError(
        "Camera access was denied or unavailable. You can still add items manually below."
      );
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const switchCamera = () => {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    if (cameraActive) {
      startCamera(next);
    }
  };

  const handleRetryOcr = async (det: LiveDetection) => {
    if (!det.last_snapshot) return;
    setDetections((prev) =>
      prev.map((d) => (d.id === det.id ? { ...d, status: "processing" } : d))
    );
    try {
      const url = URL.createObjectURL(det.last_snapshot);
      const Tesseract = (await import("tesseract.js")).default;
      const res = await Tesseract.recognize(url, "eng");
      URL.revokeObjectURL(url);
      const parsed = await api.scan.parseOcrText(res.data.text || "");
      setDetections((prev) => {
        const { list } = mergeDetection(prev, {
          barcode: det.barcode,
          name: parsed.product_name || det.name,
          name_confidence: parsed.name_confidence || det.name_confidence,
          mfg_date: parsed.mfg_date || det.mfg_date,
          expiry_date:
            !parsed.needs_manual_expiry && parsed.expiry_date
              ? parsed.expiry_date
              : "",
          date_type: parsed.date_type || det.date_type,
          candidate_dates: parsed.candidate_dates || [],
          confidence_note: parsed.message,
          active_target_id: det.id,
        });
        return list;
      });
    } catch {
      setDetections((prev) =>
        prev.map((d) =>
          d.id === det.id
            ? {
                ...d,
                status: computeDetectionStatus(
                  d.name,
                  d.name_confidence,
                  d.expiry_date
                ),
              }
            : d
        )
      );
    }
  };

  const handleRetryAi = async (det: LiveDetection) => {
    if (!det.last_snapshot) return;
    setDetections((prev) =>
      prev.map((d) => (d.id === det.id ? { ...d, status: "processing" } : d))
    );
    try {
      const vRes = await api.scan.visionScan(det.last_snapshot);
      setDetections((prev) =>
        prev.map((d) => {
          if (d.id !== det.id) return d;
          const nextName = vRes.product_name || d.name;
          const nextConf = vRes.product_name ? "high" : d.name_confidence;
          const nextExp = vRes.expiry_date || d.expiry_date;
          return {
            ...d,
            name: nextName,
            name_confidence: nextConf,
            brand: vRes.brand || d.brand,
            mfg_date: vRes.mfg_date || d.mfg_date,
            expiry_date: nextExp,
            date_type: vRes.date_type || d.date_type,
            status: computeDetectionStatus(nextName, nextConf, nextExp),
            confidence_note: nextExp ? vRes.message : EXPIRY_NOT_VISIBLE_MSG,
            field_sources: {
              ...d.field_sources,
              ...(vRes.expiry_date ? { expiry_date: "AI Vision" } : {}),
            },
          };
        })
      );
    } catch (err) {
      setDetections((prev) =>
        prev.map((d) =>
          d.id === det.id
            ? {
                ...d,
                status: "needs_confirmation",
                confidence_note:
                  err instanceof Error ? err.message : "AI retry unavailable.",
              }
            : d
        )
      );
    }
  };

  const updateDetection = (id: string, patch: Partial<LiveDetection>) => {
    setDetections((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const next = { ...d, ...patch };
        if ("name" in patch && next.name.trim()) {
          next.name_confidence = "high";
        }
        next.status = computeDetectionStatus(
          next.name,
          next.name_confidence,
          next.expiry_date
        );
        return next;
      })
    );
  };

  const addManualRow = () => {
    const { list, matchedId } = mergeDetection(detections, {
      name: "",
      name_confidence: "none",
      force_new_batch: true,
      confidence_note: EXPIRY_NOT_VISIBLE_MSG,
      field_sources: { name: "Manual", expiry_date: "Manual" },
    });
    setActiveTarget(matchedId);
    setDetections(list);
  };

  const handleLabelSheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || uploadingSheet) return;
    setUploadingSheet(true);
    setCameraError(null);
    setSaveMessage(null);
    setScanStateLabel(`Scanning ${file.name}...`);

    try {
      let ocrText = "";
      if (file.type.startsWith("image/")) {
        try {
          const url = URL.createObjectURL(file);
          const Tesseract = (await import("tesseract.js")).default;
          const res = await Tesseract.recognize(url, "eng");
          URL.revokeObjectURL(url);
          ocrText = res.data.text || "";
        } catch {
          // ignore client OCR error and let backend handle it
        }
      }

      const res = await api.scan.labelSheet(file, ocrText);
      if (!res.items || res.items.length === 0) {
        setCameraError(
          "Could not extract labels from that file. Make sure it is a clear label photo or text PDF."
        );
        setScanStateLabel("No labels detected in file");
        return;
      }

      setDetections((prev) => {
        let nextList = [...prev];
        for (const it of res.items) {
          const merged = mergeDetection(nextList, {
            name: it.product_name,
            name_confidence: it.name_confidence || "high",
            brand: it.brand || "",
            category: it.category || "Other",
            quantity: it.quantity || 1,
            unit: it.unit || "pcs",
            mfg_date: it.mfg_date || "",
            expiry_date: it.expiry_date || "",
            date_type: it.date_type || "Expiry",
            barcode: it.barcode || "",
            force_new_batch: true,
            confidence_note: it.expiry_date
              ? `Extracted ${it.date_type || "Expiry"} (${it.expiry_date}) from ${file.name}`
              : EXPIRY_NOT_VISIBLE_MSG,
            field_sources: {
              name: "Label Sheet",
              ...(it.expiry_date ? { expiry_date: "Label Sheet" } : {}),
            },
          });
          nextList = merged.list;
        }
        return nextList;
      });
      setActiveTarget(null);
      setScanStateLabel(`Extracted ${res.items.length} product(s) from ${file.name}!`);
      setSaveMessage(
        `Scanned ${res.items.length} product(s) automatically from ${file.name}. Review and click "Add Ready Items to Inventory".`
      );
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : "Failed to scan uploaded label sheet."
      );
    } finally {
      setUploadingSheet(false);
    }
  };

  const readyItems = detections.filter(
    (d) =>
      Boolean(d.name.trim()) &&
      d.name_confidence !== "low" &&
      d.name_confidence !== "none" &&
      Boolean(d.expiry_date)
  );
  const pendingItemsCount = detections.length - readyItems.length;
  const activeDetection = detections.find((d) => d.id === activeTargetId) || null;

  const handleConfirmReady = async () => {
    if (savingAll || readyItems.length === 0) return;
    setCameraError(null);
    setSaveMessage(null);

    setSavingAll(true);
    try {
      const receiptGroups = new Map<number, LiveDetection[]>();
      const standalone: LiveDetection[] = [];

      for (const det of readyItems) {
        const recId = det.receipt_match?.matched_receipt_item?.receipt_id;
        if (recId) {
          const list = receiptGroups.get(recId) || [];
          list.push(det);
          receiptGroups.set(recId, list);
        } else {
          standalone.push(det);
        }
      }

      for (const [recId, group] of receiptGroups.entries()) {
        await api.receipts.reconcile(
          recId,
          group.map((d) => ({
            receipt_item_id: d.receipt_match?.matched_receipt_item?.id,
            name: d.name.trim(),
            brand: d.brand.trim() || null,
            category: d.category,
            quantity: Number(d.quantity) || 1,
            unit: d.unit,
            purchase_date: d.receipt_match?.purchase_date || todayStr,
            mfg_date: d.mfg_date || null,
            expiry_date: d.expiry_date,
            date_type: d.date_type,
            barcode: d.barcode || null,
            purchase_price: d.purchase_price ? Number(d.purchase_price) : null,
            field_sources: d.field_sources,
          }))
        );
      }

      if (standalone.length > 0) {
        await api.items.createBatch(
          standalone.map((d) => ({
            name: d.name.trim(),
            brand: d.brand.trim() || null,
            category: d.category,
            quantity: Number(d.quantity) || 1,
            unit: d.unit,
            purchase_date: todayStr,
            mfg_date: d.mfg_date || null,
            expiry_date: d.expiry_date,
            date_type: d.date_type,
            barcode: d.barcode || null,
            purchase_price: d.purchase_price ? Number(d.purchase_price) : null,
            field_sources: d.field_sources,
          }))
        );
      }

      const savedIds = new Set(readyItems.map((r) => r.id));
      const remaining = detections.filter((d) => !savedIds.has(d.id));
      setDetections(remaining);
      setSaveMessage(
        remaining.length > 0
          ? `Added ${readyItems.length} item(s). ${remaining.length} item(s) still pending expiry date.`
          : `Added ${readyItems.length} product(s) to your inventory!`
      );

      if (remaining.length === 0) {
        stopCamera();
        setTimeout(() => router.push("/inventory"), 1000);
      }
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : "Failed to save detected items."
      );
    } finally {
      setSavingAll(false);
    }
  };

  const statusBadge = (s: DetectionStatus) => {
    const map: Record<DetectionStatus, { label: string; cls: string }> = {
      detected: { label: "Detected", cls: "bg-sky-100 text-sky-800" },
      processing: { label: "Processing...", cls: "bg-indigo-100 text-indigo-800" },
      needs_confirmation: { label: "Needs Confirmation", cls: "bg-amber-100 text-amber-900" },
      identified: { label: "Successfully Identified", cls: "bg-emerald-100 text-emerald-800" },
      unable_to_identify: { label: "Unable to Identify", cls: "bg-red-100 text-red-800" },
    };
    return map[s];
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white flex items-center gap-2.5">
              <ScanLine className="w-7 h-7 text-emerald-600" />
              FoodLoop LiveScan
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Point your rear camera at groceries to continuously detect barcodes, product names, and expiry dates—then confirm everything together.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={sheetInputRef}
              type="file"
              accept="application/pdf,image/*"
              onChange={handleLabelSheetUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => sheetInputRef.current?.click()}
              disabled={uploadingSheet}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-sm disabled:opacity-60"
            >
              {uploadingSheet ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {uploadingSheet ? "Scanning File..." : "Scan PDF / Image"}
            </button>
            <button
              onClick={addManualRow}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--bg-mint)] text-emerald-900 font-bold text-sm"
            >
              <Plus className="w-4 h-4" />
              Add Manual Entry
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-5 gap-6 items-start w-full min-w-0">
          {/* Left: Live Camera Feed */}
          <div className="lg:col-span-2 min-w-0 w-full rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 sm:p-5 shadow-xs space-y-4">
            <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] flex items-center justify-center">
              {cameraActive ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-4 top-3 flex items-center justify-between">
                    <span className="px-3 py-1 rounded-full bg-black/60 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-xs">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          paused ? "bg-amber-400" : "bg-emerald-400 animate-pulse"
                        }`}
                      />
                      {paused ? "Paused" : "Live"}
                    </span>
                    <div className="flex gap-1.5">
                      {torchSupported && (
                        <button
                          type="button"
                          onClick={toggleTorch}
                          aria-label="Toggle flashlight"
                          className={`p-2 rounded-full backdrop-blur-xs ${
                            torchOn ? "bg-amber-400 text-black" : "bg-black/60 text-white"
                          }`}
                        >
                          <Flashlight className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={switchCamera}
                        aria-label="Switch camera"
                        className="p-2 rounded-full bg-black/60 text-white backdrop-blur-xs"
                      >
                        <SwitchCamera className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 to-transparent text-white text-xs font-medium">
                    {scanStateLabel}
                  </div>
                </>
              ) : (
                <div className="text-center p-6 text-slate-300 space-y-2">
                  <ScanLine className="w-12 h-12 mx-auto text-emerald-400" />
                  <p className="font-display font-bold text-base text-white">
                    Rear Camera Ready
                  </p>
                  <p className="text-xs opacity-80">
                    Samples frames smartly with cooldown deduplication—no duplicate scans.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="flex-1 py-3.5 px-5 rounded-2xl bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2 dark:bg-emerald-500 dark:text-emerald-950"
                >
                  <Play className="w-4 h-4" />
                  Start LiveScan
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    className="flex-1 py-3 px-4 rounded-2xl bg-amber-100 text-amber-900 font-bold text-sm flex items-center justify-center gap-2"
                  >
                    {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    {paused ? "Resume" : "Pause"}
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="flex-1 py-3 px-4 rounded-2xl bg-red-100 text-red-700 font-bold text-sm flex items-center justify-center gap-2"
                  >
                    <Square className="w-4 h-4" />
                    Stop
                  </button>
                </>
              )}
            </div>

            {/* Guided Sequential Product Status Banner */}
            {cameraActive && activeDetection && (
              <div
                className={`rounded-2xl border p-3.5 text-xs space-y-2 ${
                  activeDetection.status === "identified"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                    : "border-amber-300 bg-amber-50 text-amber-950"
                }`}
              >
                {activeDetection.status === "identified" ? (
                  <>
                    <div className="flex items-center gap-2 font-bold">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>
                        Captured: {activeDetection.name} (Exp: {activeDetection.expiry_date})
                      </span>
                    </div>
                    <p className="opacity-85">
                      You can now move to the next product!
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTarget(null);
                        lastSigRef.current = null;
                        setScanStateLabel("Ready! Point camera at your next product...");
                      }}
                      className="w-full rounded-xl bg-emerald-700 py-2 font-bold text-white hover:bg-emerald-800"
                    >
                      Scan Next Product
                    </button>
                  </>
                ) : (
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-bold">
                        {!activeDetection.name.trim()
                          ? "Waiting for product name..."
                          : !activeDetection.expiry_date
                          ? `Got "${activeDetection.name}" — waiting for expiry date...`
                          : "Confirm product details"}
                      </p>
                      <p className="opacity-85">
                        {!activeDetection.name.trim()
                          ? "Show the front label or barcode so FoodLoop can identify the product."
                          : "Turn the package around to show the EXP / Use By / Best Before date."}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {visionConfigured && (
              <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--bg-mint)]/50 text-xs font-semibold cursor-pointer">
                <span className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  Selective Gemini Vision Assist (for blurry labels)
                </span>
                <input
                  type="checkbox"
                  checked={aiAssistEnabled}
                  onChange={(e) => setAiAssistEnabled(e.target.checked)}
                  className="accent-emerald-700"
                />
              </label>
            )}

            <div className="rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)] p-3.5 text-xs text-[var(--text-muted)] space-y-1">
              <p className="font-bold text-[var(--text-primary)]">Tips for Best Results:</p>
              <p>• Scan the barcode first, then turn the package to show EXP / USE BY / BEST BEFORE.</p>
              <p>• Holding on one item won&apos;t duplicate it; click &ldquo;+ Batch&rdquo; for extra batches.</p>
              <p>• Items without visible expiry stay pending until you scan or enter the date.</p>
            </div>
          </div>

          {/* Right: Collected Detections Queue */}
          <div className="lg:col-span-3 min-w-0 w-full rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 sm:p-5 shadow-xs space-y-4 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold">
                  Detected Groceries ({detections.length})
                </h2>
                {pendingItemsCount > 0 && (
                  <p className="text-xs text-amber-700 dark:text-amber-300 font-medium">
                    {pendingItemsCount} item(s) still need confirmation before saving
                  </p>
                )}
              </div>
              {readyItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleConfirmReady}
                  disabled={savingAll}
                  className="px-5 py-2.5 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-xs shadow-sm disabled:opacity-60 flex items-center gap-1.5 dark:bg-emerald-500 dark:text-emerald-950"
                >
                  {savingAll ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  Save Confirmed ({readyItems.length})
                </button>
              )}
            </div>

            {cameraError && (
              <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {cameraError}
              </div>
            )}
            {saveMessage && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                {saveMessage}
              </div>
            )}

            {detections.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-cream)] border border-dashed border-[var(--border-soft)] p-10 text-center text-sm text-[var(--text-muted)]">
                No products detected yet. Start LiveScan or click &ldquo;Add Manual Entry&rdquo;.
              </div>
            ) : (
              <div className="space-y-4">
                {detections.map((det) => {
                  const badge = statusBadge(det.status);
                  const isLowConfName = det.name_confidence === "low" || det.name_confidence === "none";
                  return (
                    <div
                      key={det.id}
                      onClick={() => {
                        activeTargetIdRef.current = det.id;
                      }}
                      className="rounded-2xl bg-[var(--bg-cream)] border border-[var(--border-soft)] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          {isLowConfName && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900">
                              Verify Name
                            </span>
                          )}
                          {det.receipt_match?.matched_receipt_item && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-900 flex items-center gap-1">
                              <ReceiptText className="w-3 h-3" />
                              Matched Receipt ({det.receipt_match.store_name})
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDetections((prev) => [createBatchClone(det), ...prev])
                            }
                            title="Add another batch of this product"
                            className="px-2.5 py-1 rounded-xl bg-[var(--bg-mint)] text-emerald-900 text-xs font-bold flex items-center gap-1"
                          >
                            <CopyPlus className="w-3 h-3" />
                            + Batch
                          </button>
                          {det.last_snapshot && (
                            <button
                              type="button"
                              onClick={() => handleRetryOcr(det)}
                              className="px-2.5 py-1 rounded-xl bg-sky-100 text-sky-900 text-xs font-bold flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Retry OCR
                            </button>
                          )}
                          {visionConfigured && det.last_snapshot && (
                            <button
                              type="button"
                              onClick={() => handleRetryAi(det)}
                              className="px-2.5 py-1 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold flex items-center gap-1"
                            >
                              <RefreshCw className="w-3 h-3" />
                              AI Retry
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setDetections((prev) => prev.filter((x) => x.id !== det.id))
                            }
                            aria-label="Remove detection"
                            className="p-1.5 rounded-xl bg-red-50 text-red-600 hover:bg-red-100"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <p
                        className={`text-xs font-medium ${
                          !det.expiry_date
                            ? "text-amber-800 dark:text-amber-300"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        {det.confidence_note}
                      </p>

                      {det.candidate_dates.length >= 2 && !det.expiry_date && (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-semibold text-[var(--text-muted)]">
                            Tap detected date to set as expiry:
                          </span>
                          {det.candidate_dates.map((cd) => (
                            <button
                              key={cd}
                              type="button"
                              onClick={() =>
                                updateDetection(det.id, {
                                  expiry_date: cd,
                                  confidence_note: `Selected expiry date ${cd}`,
                                })
                              }
                              className="px-2.5 py-1 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold"
                            >
                              {cd}
                            </button>
                          ))}
                        </div>
                      )}

                      {Object.keys(det.field_sources).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 text-[10px]">
                          {Object.entries(det.field_sources).map(([k, v]) => (
                            <span
                              key={k}
                              className="px-2 py-0.5 rounded-full bg-[var(--bg-mint)] text-emerald-900 font-semibold"
                            >
                              {k}: {v}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="grid sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={det.name}
                          onChange={(e) => updateDetection(det.id, { name: e.target.value })}
                          placeholder="Product name *"
                          className={`px-3 py-2 rounded-xl border text-sm ${
                            isLowConfName
                              ? "border-amber-400 bg-amber-50/40"
                              : "border-[var(--border-soft)] bg-[var(--bg-card)]"
                          }`}
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={det.category}
                            onChange={(e) => updateDetection(det.id, { category: e.target.value })}
                            className="px-2.5 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] text-xs"
                          >
                            {FOOD_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={det.purchase_price}
                            onChange={(e) =>
                              updateDetection(det.id, { purchase_price: e.target.value })
                            }
                            placeholder="Price ₹"
                            className="px-2.5 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] text-xs"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={det.quantity}
                          onChange={(e) =>
                            updateDetection(det.id, { quantity: Number(e.target.value) })
                          }
                          className="px-2.5 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] text-xs"
                        />
                        <select
                          value={det.unit}
                          onChange={(e) => updateDetection(det.id, { unit: e.target.value })}
                          className="px-2 py-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] text-xs"
                        >
                          {FOOD_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          value={det.expiry_date}
                          onChange={(e) =>
                            updateDetection(det.id, { expiry_date: e.target.value })
                          }
                          className={`px-2.5 py-2 rounded-xl border text-xs ${
                            !det.expiry_date
                              ? "border-amber-400 bg-amber-50/60"
                              : "border-[var(--border-soft)] bg-[var(--bg-card)]"
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
