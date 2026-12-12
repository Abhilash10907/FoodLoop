import type { DateType, ReceiptMatchCandidate } from "./types";

export type NameConfidence = "high" | "medium" | "low" | "none";

export type DetectionStatus =
  | "detected"
  | "processing"
  | "needs_confirmation"
  | "identified"
  | "unable_to_identify";

export interface LiveDetection {
  id: string;
  name: string;
  name_confidence: NameConfidence;
  ocr_name_votes: Record<string, number>;
  brand: string;
  category: string;
  quantity: number;
  unit: string;
  barcode: string;
  mfg_date: string;
  expiry_date: string;
  date_type: DateType;
  candidate_dates: string[];
  purchase_price: string;
  status: DetectionStatus;
  confidence_note: string;
  receipt_match?: ReceiptMatchCandidate | null;
  field_sources: Record<string, string>;
  last_snapshot?: File | null;
  detected_at: number;
}

export interface IncomingDetection {
  name?: string;
  name_confidence?: NameConfidence;
  brand?: string;
  category?: string;
  quantity?: number;
  unit?: string;
  barcode?: string;
  mfg_date?: string;
  expiry_date?: string;
  date_type?: DateType;
  candidate_dates?: string[];
  confidence_note?: string;
  field_sources?: Record<string, string>;
  snapshotFile?: File | null;
  force_new_batch?: boolean;
  active_target_id?: string | null;
}

export const EXPIRY_NOT_VISIBLE_MSG =
  "Expiry date not visible. Turn the package around or adjust the camera.";

const CONF_RANK: Record<NameConfidence, number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
};

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2)
  );
}

function tokenOverlap(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const w of ta) {
    if (tb.has(w)) inter++;
  }
  const union = new Set([...ta, ...tb]).size;
  return union > 0 ? inter / union : 0;
}

export function shouldSkipByCooldown(
  cooldownMap: Map<string, number>,
  key: string,
  nowMs: number,
  cooldownMs = 5000,
  needsEnrichment = false
): boolean {
  if (!key || needsEnrichment) return false;
  const lastSeen = cooldownMap.get(key);
  if (lastSeen !== undefined && nowMs - lastSeen < cooldownMs) {
    return true;
  }
  cooldownMap.set(key, nowMs);
  return false;
}

export function computeDetectionStatus(
  name: string,
  nameConf: NameConfidence,
  expiryDate: string
): DetectionStatus {
  const hasName = Boolean(name.trim());
  const hasExpiry = Boolean(expiryDate.trim());
  if (hasName && hasExpiry && nameConf !== "low" && nameConf !== "none") {
    return "identified";
  }
  if (hasName || hasExpiry) {
    return "needs_confirmation";
  }
  return "unable_to_identify";
}

function resolveNameUpdate(
  existingName: string,
  existingConf: NameConfidence,
  existingVotes: Record<string, number>,
  incomingName: string,
  incomingConf: NameConfidence
): { name: string; confidence: NameConfidence; votes: Record<string, number> } {
  const votes = { ...existingVotes };
  const cleanIn = incomingName.trim();
  if (!cleanIn) {
    return { name: existingName, confidence: existingConf, votes };
  }

  // Barcode DB or Gemini Vision ("high") always wins over OCR guesses
  if (incomingConf === "high") {
    return { name: cleanIn, confidence: "high", votes };
  }

  // Never downgrade a high-confidence name
  if (existingConf === "high" && existingName.trim()) {
    return { name: existingName, confidence: existingConf, votes };
  }

  const key = cleanIn.toLowerCase();
  votes[key] = (votes[key] || 0) + 1;

  // Multi-frame agreement: 2+ frames seeing the same OCR name promotes low -> medium
  const effectiveConf: NameConfidence =
    votes[key] >= 2 && CONF_RANK[incomingConf] < CONF_RANK.medium
      ? "medium"
      : incomingConf;

  // Do not accept a single uncertain low-confidence OCR guess as the product name
  if (effectiveConf === "low" && !existingName.trim()) {
    return { name: "", confidence: "none", votes };
  }

  if (!existingName.trim() || CONF_RANK[effectiveConf] > CONF_RANK[existingConf]) {
    return { name: cleanIn, confidence: effectiveConf, votes };
  }

  return { name: existingName, confidence: existingConf, votes };
}

export function mergeDetection(
  prevList: LiveDetection[],
  incoming: IncomingDetection,
  nowMs = Date.now()
): { list: LiveDetection[]; matchedId: string } {
  const inBarcode = (incoming.barcode || "").trim();
  const inName = (incoming.name || "").trim();
  const inNameConf: NameConfidence =
    incoming.name_confidence || (inName ? "low" : "none");
  const inExpiry = (incoming.expiry_date || "").trim();
  const inCandidates = incoming.candidate_dates || [];

  let matchIdx = -1;

  if (!incoming.force_new_batch) {
    matchIdx = prevList.findIndex((d) => {
      // 1. Exact barcode match
      if (inBarcode && d.barcode && d.barcode === inBarcode) {
        if (!inExpiry || !d.expiry_date || d.expiry_date === inExpiry) {
          return true;
        }
      }
      // 2. Name match (exact or >= 0.5 token overlap) when expiry matches or one side lacks expiry
      if (inName && d.name) {
        const sameName =
          d.name.toLowerCase() === inName.toLowerCase() ||
          tokenOverlap(d.name, inName) >= 0.5;
        if (sameName && (!inExpiry || !d.expiry_date || d.expiry_date === inExpiry)) {
          return true;
        }
      }
      return false;
    });

    // 3. Attach missing fields (e.g. expiry date or name) to active_target_id ONLY if
    // the incoming frame does NOT represent a different barcode or a different product name.
    if (matchIdx === -1 && incoming.active_target_id) {
      const activeIdx = prevList.findIndex((d) => {
        if (d.id !== incoming.active_target_id) return false;
        if (inBarcode && d.barcode && d.barcode !== inBarcode) return false;
        if (
          inName &&
          d.name &&
          (inNameConf === "high" || inNameConf === "medium") &&
          d.name.toLowerCase() !== inName.toLowerCase() &&
          tokenOverlap(d.name, inName) < 0.35
        ) {
          // Camera moved to a different product! Do not merge into old target.
          return false;
        }
        const missingName = !d.name.trim() || d.name_confidence === "low" || d.name_confidence === "none";
        const missingExpiry = !d.expiry_date;
        return missingName || missingExpiry;
      });
      if (activeIdx >= 0) {
        matchIdx = activeIdx;
      }
    }

    // 4. Fallback: if incoming only has expiry/dates (no barcode, no strong name)
    // attach it to the most recent pending item missing an expiry date.
    if (
      matchIdx === -1 &&
      !inBarcode &&
      (!inName || inNameConf === "low" || inNameConf === "none") &&
      (inExpiry || inCandidates.length > 0)
    ) {
      matchIdx = prevList.findIndex((d) => !d.expiry_date);
    }
  }

  if (matchIdx >= 0) {
    const existing = prevList[matchIdx];
    const nameRes = resolveNameUpdate(
      existing.name,
      existing.name_confidence,
      existing.ocr_name_votes,
      inName,
      inNameConf
    );

    const mergedExpiry = existing.expiry_date || inExpiry;
    const mergedMfg = existing.mfg_date || incoming.mfg_date || "";
    const mergedCandidates = Array.from(
      new Set([...(existing.candidate_dates || []), ...inCandidates])
    );

    let note = incoming.confidence_note || existing.confidence_note;
    if (!mergedExpiry) {
      note =
        mergedCandidates.length >= 2
          ? "Multiple dates detected without clear labels. Please confirm which date is the expiry date."
          : EXPIRY_NOT_VISIBLE_MSG;
    }

    const updated: LiveDetection = {
      ...existing,
      name: nameRes.name,
      name_confidence: nameRes.confidence,
      ocr_name_votes: nameRes.votes,
      brand: existing.brand || incoming.brand || "",
      category:
        existing.category !== "Other"
          ? existing.category
          : incoming.category || existing.category,
      quantity: existing.quantity || incoming.quantity || 1,
      unit:
        existing.unit !== "pcs"
          ? existing.unit
          : incoming.unit || existing.unit,
      barcode: existing.barcode || inBarcode,
      mfg_date: mergedMfg,
      expiry_date: mergedExpiry,
      date_type: mergedExpiry
        ? incoming.date_type || existing.date_type
        : existing.date_type,
      candidate_dates: mergedCandidates,
      status: computeDetectionStatus(
        nameRes.name,
        nameRes.confidence,
        mergedExpiry
      ),
      confidence_note: note,
      field_sources: {
        ...existing.field_sources,
        ...(incoming.field_sources || {}),
      },
      last_snapshot: incoming.snapshotFile || existing.last_snapshot,
      detected_at: nowMs,
    };

    const next = [...prevList];
    next[matchIdx] = updated;
    return { list: next, matchedId: updated.id };
  }

  // Create new detection (only promote name if medium/high confidence)
  const votes: Record<string, number> = {};
  if (inName) {
    votes[inName.toLowerCase()] = 1;
  }
  const initialName = inNameConf === "low" ? "" : inName;
  const initialConf: NameConfidence = inNameConf === "low" ? "none" : inNameConf;

  let note = incoming.confidence_note || "";
  if (!inExpiry) {
    note =
      inCandidates.length >= 2
        ? "Multiple dates detected without clear labels. Please confirm which date is the expiry date."
        : EXPIRY_NOT_VISIBLE_MSG;
  } else if (!initialName) {
    note = "Expiry date detected! Show front label or barcode to capture product name.";
  }

  const created: LiveDetection = {
    id: `det-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    name: initialName,
    name_confidence: initialConf,
    ocr_name_votes: votes,
    brand: incoming.brand || "",
    category: incoming.category || "Other",
    quantity: incoming.quantity || 1,
    unit: incoming.unit || "pcs",
    barcode: inBarcode,
    mfg_date: incoming.mfg_date || "",
    expiry_date: inExpiry,
    date_type: incoming.date_type || "Expiry",
    candidate_dates: inCandidates,
    purchase_price: "",
    status: computeDetectionStatus(inName, inNameConf, inExpiry),
    confidence_note: note,
    field_sources: incoming.field_sources || {},
    last_snapshot: incoming.snapshotFile || null,
    detected_at: nowMs,
  };

  return { list: [created, ...prevList], matchedId: created.id };
}

export function createBatchClone(
  item: LiveDetection,
  nowMs = Date.now()
): LiveDetection {
  return {
    ...item,
    id: `det-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    expiry_date: "",
    mfg_date: "",
    candidate_dates: [],
    status: "needs_confirmation",
    confidence_note: EXPIRY_NOT_VISIBLE_MSG,
    detected_at: nowMs,
  };
}
