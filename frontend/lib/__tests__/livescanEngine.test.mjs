import test from "node:test";
import assert from "node:assert/strict";
import {
  createBatchClone,
  EXPIRY_NOT_VISIBLE_MSG,
  mergeDetection,
  shouldSkipByCooldown,
} from "../livescanEngine.ts";

test("1. Cooldown & deduplication prevent duplicate entries over 5-10 seconds on one product", () => {
  const cooldown = new Map();
  let list = [];

  // Frame 1 at t=0ms: barcode + product name + expiry
  assert.equal(shouldSkipByCooldown(cooldown, "bc:8901234567890", 1000, 5000, false), false);
  list = mergeDetection(list, {
    barcode: "8901234567890",
    name: "Amul Taaza Milk",
    name_confidence: "high",
    expiry_date: "2026-12-20",
    date_type: "Use By",
  }, 1000).list;

  // Frames 2..5 at t=2000ms..4500ms: cooled down!
  assert.equal(shouldSkipByCooldown(cooldown, "bc:8901234567890", 2500, 5000, false), true);
  assert.equal(shouldSkipByCooldown(cooldown, "bc:8901234567890", 4500, 5000, false), true);

  // Frame 6 at t=7000ms (after cooldown): still merges into the 1 existing entry
  assert.equal(shouldSkipByCooldown(cooldown, "bc:8901234567890", 7000, 5000, false), false);
  list = mergeDetection(list, {
    barcode: "8901234567890",
    name: "Amul Taaza Milk",
    name_confidence: "high",
    expiry_date: "2026-12-20",
  }, 7000).list;

  assert.equal(list.length, 1);
  assert.equal(list[0].status, "identified");
});

test("2. Product without visible expiry stays pending and enriches when package is turned", () => {
  let list = [];
  // Frame 1: Barcode scanned, no expiry visible
  const r1 = mergeDetection(list, {
    barcode: "8901112223334",
    name: "Britannia Brown Bread",
    name_confidence: "high",
  }, 1000);
  list = r1.list;

  assert.equal(list.length, 1);
  assert.equal(list[0].status, "needs_confirmation");
  assert.equal(list[0].expiry_date, "");
  assert.equal(list[0].confidence_note, EXPIRY_NOT_VISIBLE_MSG);

  // Frame 2: User turns package around -> OCR sees USE BY 2026-12-18 (no barcode in frame)
  const r2 = mergeDetection(list, {
    expiry_date: "2026-12-18",
    date_type: "Use By",
    active_target_id: r1.matchedId,
  }, 2500);
  list = r2.list;

  assert.equal(list.length, 1);
  assert.equal(list[0].expiry_date, "2026-12-18");
  assert.equal(list[0].date_type, "Use By");
  assert.equal(list[0].status, "identified");
});

test("3. Multiple different products are detected separately and batch clone allows intentional duplicates", () => {
  let list = [];
  list = mergeDetection(list, {
    barcode: "111",
    name: "Milk",
    name_confidence: "high",
    expiry_date: "2026-12-15",
  }, 1000).list;
  list = mergeDetection(list, {
    barcode: "222",
    name: "Bread",
    name_confidence: "high",
    expiry_date: "2026-12-16",
  }, 2000).list;
  list = mergeDetection(list, {
    barcode: "333",
    name: "Curd",
    name_confidence: "high",
    expiry_date: "2026-12-18",
  }, 3000).list;

  assert.equal(list.length, 3);

  // Intentional separate batch of Milk
  const batch2 = createBatchClone(list[2], 4000);
  list = [batch2, ...list];
  assert.equal(list.length, 4);
  assert.equal(list[0].name, "Milk");
  assert.equal(list[0].expiry_date, "");
  assert.equal(list[0].status, "needs_confirmation");
});

test("4. Single uncertain OCR name stays low-confidence; multi-frame voting & barcode DB upgrade it", () => {
  let list = [];
  // Frame 1: single uncertain OCR name
  list = mergeDetection(list, {
    name: "Fresh Curd",
    name_confidence: "low",
    expiry_date: "2026-12-19",
  }, 1000).list;

  assert.equal(list[0].name_confidence, "low");
  assert.equal(list[0].status, "needs_confirmation");

  // Frame 2: second frame agrees on same OCR name -> promotes to medium -> identified
  list = mergeDetection(list, {
    name: "Fresh Curd",
    name_confidence: "low",
    expiry_date: "2026-12-19",
  }, 2000).list;

  assert.equal(list[0].name_confidence, "medium");
  assert.equal(list[0].status, "identified");

  // Frame 3: Barcode DB returns official product name -> overrides OCR name with high confidence
  list = mergeDetection(list, {
    name: "Mother Dairy Classic Curd",
    name_confidence: "high",
    barcode: "890123",
    expiry_date: "2026-12-19",
  }, 3000).list;

  assert.equal(list[0].name, "Mother Dairy Classic Curd");
  assert.equal(list[0].name_confidence, "high");
});
