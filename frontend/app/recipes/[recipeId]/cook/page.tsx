"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  ListChecks,
  Loader2,
  MessageCircle,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  ShoppingCart,
  Sparkles,
  Timer,
  Trash2,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import {
  CookingSession,
  CookingTimerState,
  DetailedIngredient,
  DetailedStep,
  Recipe,
} from "@/lib/types";

interface LocalCookingBackup {
  sessionId?: number;
  current_step: number;
  completed_steps: number[];
  checked_ingredients: string[];
  servings: number;
  timers_state: CookingTimerState[];
  updatedAt: number;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  imagePreview?: string;
}

function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatQuantity(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return "";
  const rounded = Math.round(qty * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function normalizeTimersOnRestore(timers: CookingTimerState[]): CookingTimerState[] {
  const now = Date.now();
  return timers.map((t) => {
    if (!t.running) return t;
    if (t.target_end_ms) {
      const remaining = Math.max(0, Math.ceil((t.target_end_ms - now) / 1000));
      return {
        ...t,
        remaining_seconds: remaining,
        running: remaining > 0,
        target_end_ms: remaining > 0 ? t.target_end_ms : null,
        updated_at: now,
      };
    }
    const elapsed = Math.max(0, Math.floor((now - (t.updated_at || now)) / 1000));
    const remaining = Math.max(0, t.remaining_seconds - elapsed);
    return {
      ...t,
      remaining_seconds: remaining,
      running: remaining > 0,
      target_end_ms: remaining > 0 ? now + remaining * 1000 : null,
      updated_at: now,
    };
  });
}

function playTimerChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.8);
  } catch {
    // ignore audio block
  }
}

function sendTimerNotification(label: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission === "granted") {
    try {
      new Notification("FoodLoop Timer Complete", {
        body: `${label} has finished!`,
      });
    } catch {
      // ignore
    }
  }
}

export default function RecipeCookPage() {
  const params = useParams<{ recipeId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const recipeId = decodeURIComponent(params.recipeId || "");

  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<"details" | "cooking" | "completed">(
    searchParams.get("mode") === "cooking" ? "cooking" : "details"
  );
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [showOptionalInventoryUpdate, setShowOptionalInventoryUpdate] = useState(false);
  const [inventoryUpdatedMsg, setInventoryUpdatedMsg] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<"steps" | "ingredients" | "timers">("steps");

  // Cooking session state
  const [session, setSession] = useState<CookingSession | null>(null);
  const [servings, setServings] = useState<number>(2);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [checkedIngredients, setCheckedIngredients] = useState<string[]>([]);
  const [timers, setTimers] = useState<CookingTimerState[]>([]);
  const [completedTimerAlerts, setCompletedTimerAlerts] = useState<string[]>([]);
  const [customTimerMins, setCustomTimerMins] = useState<string>("5");
  const [customTimerLabel, setCustomTimerLabel] = useState<string>("");

  // Shopping list & finish modal state
  const [addingShopping, setAddingShopping] = useState(false);
  const [shoppingNotice, setShoppingNotice] = useState<string | null>(null);
  const [usedQuantities, setUsedQuantities] = useState<Record<number, string>>({});
  const [finishing, setFinishing] = useState(false);

  // Floating AI Cooking Chatbot state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatImageFile, setChatImageFile] = useState<File | null>(null);
  const [chatImagePreview, setChatImagePreview] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi! I am your FoodLoop Cooking Assistant. Ask me about ingredient swaps, spice levels, or upload a photo of your pan/ingredients to check progress!",
    },
  ]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const storageKey = `foodloop_cook_${recipeId}`;

  // Load recipe + existing cooking session
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        let loadedRecipe: Recipe | null = null;
        if (recipeId === "ai-custom" || recipeId.startsWith("ai-")) {
          const rawCustom = sessionStorage.getItem(`foodloop_custom_recipe_${recipeId}`);
          if (rawCustom) {
            loadedRecipe = JSON.parse(rawCustom) as Recipe;
          }
        }

        if (!loadedRecipe) {
          try {
            const res = await api.recipes.getById(recipeId);
            loadedRecipe = res.recipe;
          } catch {
            // Fallback to sessionStorage if custom recipe
            const rawCustom = sessionStorage.getItem(`foodloop_custom_recipe_${recipeId}`);
            if (rawCustom) {
              loadedRecipe = JSON.parse(rawCustom) as Recipe;
            }
          }
        }

        const sessionsRes = await api.recipes.getSessions().catch(() => null);
        const existingActive =
          sessionsRes?.active_session && sessionsRes.active_session.recipe_id === recipeId
            ? sessionsRes.active_session
            : null;

        if (!loadedRecipe && existingActive?.recipe_snapshot) {
          loadedRecipe = existingActive.recipe_snapshot;
        }

        if (!loadedRecipe) {
          if (active) setError("Recipe not found. Please return to Recipes and pick a dish.");
          return;
        }

        if (!active) return;
        setRecipe(loadedRecipe);

        // Restore session from backend or localStorage fallback
        let restoredServings = loadedRecipe.servings || 2;
        let restoredStep = 0;
        let restoredCompleted: number[] = [];
        let restoredChecked: string[] = [];
        let restoredTimers: CookingTimerState[] = [];

        if (existingActive) {
          setSession(existingActive);
          restoredServings = existingActive.servings || restoredServings;
          restoredStep = existingActive.current_step || 0;
          restoredCompleted = existingActive.completed_steps || [];
          restoredChecked = existingActive.checked_ingredients || [];
          restoredTimers = normalizeTimersOnRestore(existingActive.timers_state || []);
        } else {
          try {
            const localRaw = localStorage.getItem(storageKey);
            if (localRaw) {
              const parsed = JSON.parse(localRaw) as LocalCookingBackup;
              restoredServings = parsed.servings || restoredServings;
              restoredStep = parsed.current_step || 0;
              restoredCompleted = parsed.completed_steps || [];
              restoredChecked = parsed.checked_ingredients || [];
              restoredTimers = normalizeTimersOnRestore(parsed.timers_state || []);
            }
          } catch {
            // ignore corrupt localStorage
          }
        }

        setServings(restoredServings);
        setCurrentStep(restoredStep);
        setCompletedSteps(restoredCompleted);
        setCheckedIngredients(restoredChecked);
        setTimers(restoredTimers);

        // Initialize used quantities map for Finish modal
        const initialUsed: Record<number, string> = {};
        (loadedRecipe.matched_inventory_items || []).forEach((item) => {
          initialUsed[item.id] = "0";
        });
        setUsedQuantities(initialUsed);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load recipe.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [recipeId, storageKey]);

  // Persist progress locally + debounced to backend
  const persistProgress = useCallback(
    (
      nextStep: number,
      nextCompleted: number[],
      nextChecked: string[],
      nextServings: number,
      nextTimers: CookingTimerState[],
      targetSessionId?: number
    ) => {
      try {
        const backup: LocalCookingBackup = {
          sessionId: targetSessionId ?? session?.id,
          current_step: nextStep,
          completed_steps: nextCompleted,
          checked_ingredients: nextChecked,
          servings: nextServings,
          timers_state: nextTimers,
          updatedAt: Date.now(),
        };
        localStorage.setItem(storageKey, JSON.stringify(backup));
      } catch {
        // ignore storage errors
      }

      const sid = targetSessionId ?? session?.id;
      if (!sid) return;

      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = setTimeout(() => {
        api.recipes
          .updateSession(sid, {
            current_step: nextStep,
            completed_steps: nextCompleted,
            checked_ingredients: nextChecked,
            servings: nextServings,
            timers_state: nextTimers,
          })
          .catch(() => {
            // keep local backup if offline
          });
      }, 450);
    },
    [session?.id, storageKey]
  );

  // Tick active timers reliably using target_end_ms timestamps
  useEffect(() => {
    const hasRunning = timers.some((t) => t.running);
    if (!hasRunning) return;

    const interval = setInterval(() => {
      const now = Date.now();
      const newlyFinished: string[] = [];
      setTimers((prev) =>
        prev.map((t) => {
          if (!t.running) return t;
          const endMs = t.target_end_ms ?? now + t.remaining_seconds * 1000;
          const nextRem = Math.max(0, Math.ceil((endMs - now) / 1000));
          if (nextRem === 0) {
            newlyFinished.push(t.label);
          }
          return {
            ...t,
            remaining_seconds: nextRem,
            running: nextRem > 0,
            target_end_ms: nextRem > 0 ? endMs : null,
            updated_at: now,
          };
        })
      );
      if (newlyFinished.length > 0) {
        setCompletedTimerAlerts((prev) => [...prev, ...newlyFinished]);
        playTimerChime();
        newlyFinished.forEach((lbl) => sendTimerNotification(lbl));
      }
    }, 500);

    return () => clearInterval(interval);
  }, [timers]);

  const detailedIngredients: DetailedIngredient[] = useMemo(() => {
    if (!recipe) return [];
    const baseServings = recipe.servings || 2;
    const ratio = servings / baseServings;
    if (recipe.detailed_ingredients && recipe.detailed_ingredients.length > 0) {
      return recipe.detailed_ingredients.map((ing) => ({
        ...ing,
        quantity: Math.round(ing.quantity * ratio * 100) / 100,
      }));
    }
    const matched = new Set((recipe.matched_ingredients || []).map((m) => m.toLowerCase()));
    const expiring = new Set((recipe.expiring_ingredients || []).map((e) => e.toLowerCase()));
    return (recipe.ingredients || []).map((name) => ({
      name,
      quantity: Math.round(ratio * 100) / 100,
      unit: "unit",
      in_pantry: matched.has(name.toLowerCase()),
      expiring_soon: expiring.has(name.toLowerCase()),
    }));
  }, [recipe, servings]);

  const detailedSteps: DetailedStep[] = useMemo(() => {
    if (!recipe) return [];
    if (recipe.detailed_steps && recipe.detailed_steps.length > 0) {
      return recipe.detailed_steps;
    }
    return (recipe.steps || []).map((instruction, idx) => ({
      step_number: idx + 1,
      title: `Step ${idx + 1}`,
      instruction,
      timer_seconds: null,
      timer_label: null,
    }));
  }, [recipe]);

  const handleStartCooking = async () => {
    if (!recipe) return;
    setMode("cooking");
    try {
      const res = await api.recipes.startSession({
        recipe_id: recipe.id,
        recipe_name: recipe.name,
        recipe_snapshot: recipe,
        servings,
        current_step: currentStep,
      });
      setSession(res.session);
      persistProgress(
        currentStep,
        completedSteps,
        checkedIngredients,
        servings,
        timers,
        res.session.id
      );
    } catch {
      // Allow local cooking mode even if offline
      persistProgress(currentStep, completedSteps, checkedIngredients, servings, timers);
    }
  };

  const handleStepChange = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(detailedSteps.length - 1, nextIdx));
    setCurrentStep(clamped);
    persistProgress(clamped, completedSteps, checkedIngredients, servings, timers);
  };

  const handleNextStep = () => {
    const nextCompleted = completedSteps.includes(currentStep)
      ? completedSteps
      : [...completedSteps, currentStep];
    setCompletedSteps(nextCompleted);
    const nextIdx = Math.min(detailedSteps.length - 1, currentStep + 1);
    setCurrentStep(nextIdx);
    persistProgress(nextIdx, nextCompleted, checkedIngredients, servings, timers);
  };

  const toggleStepCompleted = (stepIdx: number) => {
    const nextCompleted = completedSteps.includes(stepIdx)
      ? completedSteps.filter((s) => s !== stepIdx)
      : [...completedSteps, stepIdx];
    setCompletedSteps(nextCompleted);
    persistProgress(currentStep, nextCompleted, checkedIngredients, servings, timers);
  };

  const toggleIngredientChecked = (name: string) => {
    const next = checkedIngredients.includes(name)
      ? checkedIngredients.filter((n) => n !== name)
      : [...checkedIngredients, name];
    setCheckedIngredients(next);
    persistProgress(currentStep, completedSteps, next, servings, timers);
  };

  const handleServingsChange = (delta: number) => {
    const next = Math.max(1, Math.min(16, servings + delta));
    setServings(next);
    persistProgress(currentStep, completedSteps, checkedIngredients, next, timers);
  };

  const addTimer = (label: string, durationSeconds: number) => {
    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission().catch(() => {});
    }
    const now = Date.now();
    const newTimer: CookingTimerState = {
      id: `t_${now}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      duration_seconds: durationSeconds,
      remaining_seconds: durationSeconds,
      running: true,
      updated_at: now,
      target_end_ms: now + durationSeconds * 1000,
    };
    const next = [...timers, newTimer];
    setTimers(next);
    persistProgress(currentStep, completedSteps, checkedIngredients, servings, next);
  };

  const toggleTimerRunning = (id: string) => {
    const now = Date.now();
    const next = timers.map((t) => {
      if (t.id !== id) return t;
      if (t.running) {
        const rem = t.target_end_ms
          ? Math.max(0, Math.ceil((t.target_end_ms - now) / 1000))
          : t.remaining_seconds;
        return {
          ...t,
          remaining_seconds: rem,
          running: false,
          target_end_ms: null,
          updated_at: now,
        };
      }
      if (t.remaining_seconds <= 0) return t;
      return {
        ...t,
        running: true,
        target_end_ms: now + t.remaining_seconds * 1000,
        updated_at: now,
      };
    });
    setTimers(next);
    persistProgress(currentStep, completedSteps, checkedIngredients, servings, next);
  };

  const resetTimer = (id: string) => {
    const now = Date.now();
    const next = timers.map((t) =>
      t.id === id
        ? {
            ...t,
            remaining_seconds: t.duration_seconds,
            running: false,
            target_end_ms: null,
            updated_at: now,
          }
        : t
    );
    setTimers(next);
    persistProgress(currentStep, completedSteps, checkedIngredients, servings, next);
  };

  const removeTimer = (id: string) => {
    const next = timers.filter((t) => t.id !== id);
    setTimers(next);
    persistProgress(currentStep, completedSteps, checkedIngredients, servings, next);
  };

  const handleAddMissingToShopping = async () => {
    if (!recipe) return;
    const missing = detailedIngredients.filter((ing) => !ing.in_pantry);
    if (missing.length === 0) return;
    setAddingShopping(true);
    setShoppingNotice(null);
    try {
      const res = await api.recipes.addShoppingItems(
        missing.map((m) => ({ name: m.name, quantity: m.quantity || 1, unit: m.unit || "unit" })),
        recipe.id
      );
      setShoppingNotice(res.message || "Missing ingredients added to your shopping list.");
    } catch (err) {
      setShoppingNotice(
        err instanceof Error ? err.message : "Could not add items to shopping list."
      );
    } finally {
      setAddingShopping(false);
    }
  };

  const handleAbandonSession = async () => {
    try {
      localStorage.removeItem(storageKey);
      if (session?.id) {
        await api.recipes.updateSession(session.id, { status: "abandoned" });
      }
    } catch {
      // ignore
    }
    router.push("/recipes");
  };

  const handleFinishCookingNow = async () => {
    if (!recipe || finishing) return;
    setFinishing(true);
    try {
      let activeSessionId = session?.id;
      if (!activeSessionId) {
        const started = await api.recipes.startSession({
          recipe_id: recipe.id,
          recipe_name: recipe.name,
          recipe_snapshot: recipe,
          servings,
          current_step: currentStep,
        });
        activeSessionId = started.session.id;
        setSession(started.session);
      }
      await api.recipes.finishSession(activeSessionId, []);
      localStorage.removeItem(storageKey);
      setMode("completed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish cooking session.");
    } finally {
      setFinishing(false);
    }
  };

  const handleOptionalInventorySubmit = async () => {
    if (!recipe || finishing) return;
    setFinishing(true);
    try {
      const usedItems = Object.entries(usedQuantities)
        .map(([itemId, val]) => ({
          item_id: Number(itemId),
          quantity_used: Number(val),
        }))
        .filter((u) => Number.isFinite(u.quantity_used) && u.quantity_used > 0);
      if (usedItems.length === 0) {
        setInventoryUpdatedMsg("No inventory changes selected.");
        setShowOptionalInventoryUpdate(false);
        return;
      }
      if (session?.id) {
        await api.recipes.finishSession(session.id, usedItems);
      }
      setInventoryUpdatedMsg("Pantry inventory updated!");
      setShowOptionalInventoryUpdate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update inventory.");
    } finally {
      setFinishing(false);
    }
  };

  const handleChatImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setChatImageFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setChatImagePreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSendChat = async () => {
    if ((!chatInput.trim() && !chatImageFile) || chatSending || !recipe) return;
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      text: chatInput.trim() || "Please check this cooking photo.",
      imagePreview: chatImagePreview || undefined,
    };
    setChatMessages((prev) => [...prev, userMsg]);
    const pendingText = userMsg.text;
    const pendingFile = chatImageFile;
    setChatInput("");
    setChatImageFile(null);
    setChatImagePreview(null);
    setChatSending(true);

    try {
      const stepObj = detailedSteps[currentStep];
      const res = await api.recipes.chat({
        message: pendingText,
        recipe_name: recipe.name,
        current_step: stepObj ? `${stepObj.title}: ${stepObj.instruction}` : undefined,
        ingredients: detailedIngredients.map((i) => `${formatQuantity(i.quantity)} ${i.unit} ${i.name}`),
        image: pendingFile,
      });
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          text: res.reply,
        },
      ]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "assistant",
          text: err instanceof Error ? err.message : "Sorry, I could not respond right now.",
        },
      ]);
    } finally {
      setChatSending(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-emerald-700">
            <Loader2 className="h-9 w-9 animate-spin" />
            <p className="font-medium">Loading recipe &amp; cooking workspace...</p>
          </div>
        </div>
      </AppShell>
    );
  }

  if (error || !recipe) {
    return (
      <AppShell>
        <div className="mx-auto max-w-2xl rounded-3xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-rose-500" />
          <h1 className="text-xl font-bold text-slate-800">{error || "Recipe unavailable"}</h1>
          <Link
            href="/recipes"
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Recipes
          </Link>
        </div>
      </AppShell>
    );
  }

  const progressPercent =
    detailedSteps.length > 0
      ? Math.round((completedSteps.length / detailedSteps.length) * 100)
      : 0;
  const activeStepObj = detailedSteps[currentStep] || detailedSteps[0];
  const missingCount = detailedIngredients.filter((i) => !i.in_pantry).length;

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 pb-32 lg:pb-24">

        {/* Timer Completion Alerts */}
        <AnimatePresence>
          {completedTimerAlerts.length > 0 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm"
            >
              <div className="flex items-center gap-2.5">
                <BellRing className="h-5 w-5 animate-bounce text-amber-600" />
                <span className="text-sm font-semibold">
                  Timer finished: {completedTimerAlerts.join(", ")}!
                </span>
              </div>
              <button
                onClick={() => setCompletedTimerAlerts([])}
                className="rounded-full p-1 text-amber-700 hover:bg-amber-100"
                aria-label="Dismiss timer notification"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {mode === "details" ? (
          /* ===================== RECIPE DETAILS VIEW ===================== */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/recipes"
                className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 shadow-sm hover:bg-emerald-50"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Recipes
              </Link>

              <button
                onClick={handleStartCooking}
                className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-6 py-3 text-sm font-bold text-white shadow-md transition hover:bg-emerald-800"
              >
                <ChefHat className="h-5 w-5" />
                {session ? "Resume Interactive Cooking" : "Start Interactive Cooking"}
              </button>
            </div>

            {recipe.incomplete_ingredients && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Some ingredient measurements were not provided by the external source and are shown as &ldquo;as needed&rdquo;.
                </span>
              </div>
            )}

            {/* Hero Card */}
            <div className="overflow-hidden rounded-3xl border border-emerald-100 bg-white shadow-sm">
              <div
                className={`relative flex flex-col justify-between gap-6 p-6 sm:p-8 lg:flex-row lg:items-center ${
                  recipe.color || "bg-gradient-to-br from-emerald-50 to-teal-50"
                }`}
              >
                <div className="space-y-3 lg:max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    {recipe.category && (
                      <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-emerald-800 shadow-sm">
                        {recipe.category}
                      </span>
                    )}
                    <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-700 shadow-sm">
                      {recipe.cuisine}
                    </span>
                    {recipe.dietary_type && (
                      <span className="rounded-full bg-emerald-800 px-3 py-1 text-xs font-semibold uppercase text-white">
                        {recipe.dietary_type.replace("_", "-")}
                      </span>
                    )}
                    {recipe.high_protein && (
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                        High Protein
                      </span>
                    )}
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        recipe.is_ai_generated
                          ? "bg-amber-200 text-amber-950"
                          : "bg-white/90 text-slate-700 shadow-sm"
                      }`}
                    >
                      {recipe.is_ai_generated
                        ? "AI-generated recipe"
                        : `Source: ${recipe.source || "FoodLoop Kitchen"}`}
                    </span>
                  </div>

                  <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                    {recipe.name}
                  </h1>
                  {recipe.description && (
                    <p className="text-base leading-relaxed text-slate-700">{recipe.description}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-4 pt-2 text-sm font-medium text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-emerald-700" />
                      Prep: {recipe.prep_time}
                    </span>
                    {recipe.cook_time && (
                      <span className="inline-flex items-center gap-1.5">
                        <Flame className="h-4 w-4 text-amber-600" />
                        Cook: {recipe.cook_time}
                      </span>
                    )}
                    {recipe.total_time && (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                        Total: {recipe.total_time}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5">
                      <Utensils className="h-4 w-4 text-emerald-700" />
                      {recipe.difficulty}
                    </span>
                  </div>
                </div>

                <div className="relative h-56 w-full shrink-0 overflow-hidden rounded-3xl bg-white shadow-md sm:h-64 lg:w-80">
                  <img
                    src={recipe.image_url || "/recipe-fallback.svg"}
                    alt={recipe.name}
                    onError={(e) => {
                      e.currentTarget.src = "/recipe-fallback.svg";
                    }}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute right-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-extrabold text-emerald-900 shadow-sm">
                    {recipe.match_score}% Pantry Match
                  </span>
                </div>
              </div>

              {/* Nutrition & Serving Bar */}
              <div className="grid grid-cols-2 gap-3 border-t border-emerald-100 bg-white p-6 sm:grid-cols-6">
                {recipe.nutrition_verified !== false && recipe.calories != null ? (
                  <>
                    <div className="rounded-2xl bg-emerald-50/70 p-3 text-center">
                      <p className="text-xs font-semibold text-slate-500">Calories</p>
                      <p className="text-lg font-bold text-slate-900">{recipe.calories} kcal</p>
                    </div>
                    <div className="rounded-2xl bg-emerald-50/70 p-3 text-center">
                      <p className="text-xs font-semibold text-slate-500">Protein</p>
                      <p className="text-lg font-bold text-slate-900">
                        {recipe.protein_grams ?? "—"}g
                      </p>
                    </div>
                    <div className="rounded-2xl bg-emerald-50/70 p-3 text-center">
                      <p className="text-xs font-semibold text-slate-500">Carbs</p>
                      <p className="text-lg font-bold text-slate-900">
                        {recipe.carbs_grams ?? "—"}g
                      </p>
                    </div>
                    <div className="rounded-2xl bg-emerald-50/70 p-3 text-center">
                      <p className="text-xs font-semibold text-slate-500">Fat</p>
                      <p className="text-lg font-bold text-slate-900">
                        {recipe.fat_grams ?? "—"}g
                      </p>
                    </div>
                    <div className="rounded-2xl bg-emerald-50/70 p-3 text-center">
                      <p className="text-xs font-semibold text-slate-500">Fiber</p>
                      <p className="text-lg font-bold text-slate-900">
                        {recipe.fiber_grams ?? "—"}g
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="col-span-2 flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:col-span-5">
                    <span>
                      {recipe.is_ai_generated
                        ? "AI-generated recipe — nutritional values are not fabricated."
                        : "Verified nutritional breakdown is not provided by TheMealDB for this dish."}
                    </span>
                    {recipe.source_url && (
                      <a
                        href={recipe.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-3 shrink-0 font-bold text-emerald-700 hover:underline"
                      >
                        Original Source
                      </a>
                    )}
                  </div>
                )}
                <div className="col-span-2 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 sm:col-span-1 sm:flex-col sm:justify-center">
                  <span className="flex items-center gap-1 text-xs font-semibold text-emerald-800">
                    <Users className="h-3.5 w-3.5" />
                    Servings
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleServingsChange(-1)}
                      className="rounded-full bg-white p-1 text-emerald-800 shadow-sm hover:bg-emerald-100"
                      aria-label="Decrease servings"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[1.5rem] text-center font-bold text-slate-900">
                      {servings}
                    </span>
                    <button
                      onClick={() => handleServingsChange(1)}
                      className="rounded-full bg-white p-1 text-emerald-800 shadow-sm hover:bg-emerald-100"
                      aria-label="Increase servings"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Two-column Details: Ingredients + Instructions */}
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Ingredients Column */}
              <div className="space-y-4 rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-bold text-slate-900">Ingredients</h2>
                  <span className="text-xs font-semibold text-slate-500">
                    Scaled for {servings} {servings === 1 ? "serving" : "servings"}
                  </span>
                </div>

                <div className="space-y-4">
                  {(
                    [
                      { key: "required", title: "Required Ingredients" },
                      { key: "staple", title: "Common Pantry Staples" },
                      { key: "optional", title: "Optional Additions" },
                    ] as const
                  ).map(({ key, title }) => {
                    const groupItems = detailedIngredients.filter(
                      (ing) => (ing.group || "required") === key
                    );
                    if (groupItems.length === 0) return null;
                    return (
                      <div key={key} className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          {title}
                        </p>
                        <ul className="space-y-2">
                          {groupItems.map((ing) => (
                            <li
                              key={`${key}-${ing.name}`}
                              className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-sm ${
                                ing.expiring_soon || ing.freshness_due
                                  ? "border-amber-200 bg-amber-50/80"
                                  : ing.in_pantry
                                  ? "border-emerald-200 bg-emerald-50/50"
                                  : "border-slate-200 bg-slate-50/60"
                              }`}
                            >
                              <div>
                                <p className="font-semibold capitalize text-slate-900">{ing.name}</p>
                                <p className="text-xs text-slate-600">
                                  {ing.unit === "to taste" || ing.unit === "as needed"
                                    ? ing.unit
                                    : `${formatQuantity(ing.quantity)} ${ing.unit}`}
                                </p>
                              </div>
                              {ing.expiring_soon ? (
                                <span className="shrink-0 rounded-full bg-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                                  Use Soon!
                                </span>
                              ) : ing.freshness_due ? (
                                <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                                  Check Freshness (Est.)
                                </span>
                              ) : ing.from_staples ? (
                                <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                                  Pantry Staple
                                </span>
                              ) : ing.in_pantry ? (
                                <span className="shrink-0 rounded-full bg-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                                  In Pantry
                                </span>
                              ) : (
                                <span className="shrink-0 rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                                  Missing
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>

                {missingCount > 0 && (
                  <div className="pt-2">
                    <button
                      onClick={handleAddMissingToShopping}
                      disabled={addingShopping}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-60"
                    >
                      <ShoppingCart className="h-4 w-4" />
                      {addingShopping
                        ? "Adding..."
                        : `Add ${missingCount} Missing to Shopping List`}
                    </button>
                    {shoppingNotice && (
                      <p className="mt-2 text-center text-xs font-medium text-emerald-700">
                        {shoppingNotice}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Instructions Preview Column */}
              <div className="space-y-4 rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold text-slate-900">Cooking Steps</h2>
                  <span className="text-xs font-semibold text-slate-500">
                    {detailedSteps.length} steps
                  </span>
                </div>

                <ol className="space-y-3">
                  {(showAllSteps ? detailedSteps : detailedSteps.slice(0, 3)).map((step) => (
                    <li
                      key={step.step_number}
                      className="flex gap-3.5 rounded-2xl border border-slate-100 bg-slate-50/60 p-4"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-xs font-bold text-white">
                        {step.step_number}
                      </span>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-slate-900">{step.title}</h3>
                          {step.timer_seconds && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              <Timer className="h-3 w-3" />
                              {formatDuration(step.timer_seconds)}
                            </span>
                          )}
                        </div>
                        <p className="text-sm leading-relaxed text-slate-700">{step.instruction}</p>
                      </div>
                    </li>
                  ))}
                </ol>

                {detailedSteps.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSteps((s) => !s)}
                    className="w-full rounded-2xl border border-emerald-200 bg-emerald-50/70 py-2.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100"
                  >
                    {showAllSteps
                      ? "Show Fewer Steps"
                      : `Show All Steps (${detailedSteps.length} total)`}
                  </button>
                )}

                <div className="pt-3">
                  <button
                    onClick={handleStartCooking}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-6 py-4 text-base font-bold text-white shadow-md transition hover:bg-emerald-800"
                  >
                    <ChefHat className="h-5 w-5" />
                    {session ? "Resume Interactive Cooking Mode" : "Start Interactive Cooking Mode"}
                  </button>
                </div>
              </div>
            </div>

            {/* Prep Requirements, Equipment & Pro Cooking Tips */}
            {((recipe.prep_requirements?.length ?? 0) > 0 ||
              (recipe.equipment?.length ?? 0) > 0 ||
              (recipe.cooking_tips?.length ?? 0) > 0 ||
              (recipe.common_mistakes?.length ?? 0) > 0) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {((recipe.prep_requirements?.length ?? 0) > 0 || (recipe.equipment?.length ?? 0) > 0) && (
                  <div className="space-y-3 rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm">
                    <h3 className="text-base font-bold text-slate-900">Before You Start</h3>
                    {(recipe.equipment?.length ?? 0) > 0 && (
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                          Equipment Needed
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {recipe.equipment!.map((eq) => (
                            <span
                              key={eq}
                              className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900"
                            >
                              {eq}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {(recipe.prep_requirements?.length ?? 0) > 0 && (
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                          Prep Requirements
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm text-slate-700">
                          {recipe.prep_requirements!.map((pr) => (
                            <li key={pr}>{pr}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {((recipe.cooking_tips?.length ?? 0) > 0 ||
                  (recipe.common_mistakes?.length ?? 0) > 0 ||
                  (recipe.serving_suggestions?.length ?? 0) > 0) && (
                  <div className="space-y-3 rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm">
                    <h3 className="text-base font-bold text-slate-900">Chef Notes &amp; Serving</h3>
                    {(recipe.cooking_tips?.length ?? 0) > 0 && (
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                          Helpful Tips
                        </p>
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-slate-700">
                          {recipe.cooking_tips!.map((tip) => (
                            <li key={tip}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {(recipe.common_mistakes?.length ?? 0) > 0 && (
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
                          Avoid These Mistakes
                        </p>
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-slate-700">
                          {recipe.common_mistakes!.map((m) => (
                            <li key={m}>{m}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {(recipe.serving_suggestions?.length ?? 0) > 0 && (
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                          Serving Suggestions
                        </p>
                        <p className="mt-1 text-sm text-slate-700">
                          {recipe.serving_suggestions!.join(" ")}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : mode === "cooking" ? (
          /* ===================== DEDICATED COOKING MODE ===================== */
          <div className="space-y-5">
            {/* Cooking Mode Header */}
            <div className="rounded-3xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setMode("details")}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Overview
                  </button>
                  <div>
                    <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                      {recipe.emoji} {recipe.name}
                    </h1>
                    <p className="text-xs font-medium text-emerald-700">
                      Step {currentStep + 1} of {detailedSteps.length} • {progressPercent}% complete
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Serving adjuster */}
                  <div className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1">
                    <Users className="h-3.5 w-3.5 text-emerald-700" />
                    <button
                      onClick={() => handleServingsChange(-1)}
                      className="rounded-full p-0.5 hover:bg-emerald-200"
                      aria-label="Decrease servings"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[1.25rem] text-center text-xs font-bold text-emerald-950">
                      {servings}
                    </span>
                    <button
                      onClick={() => handleServingsChange(1)}
                      className="rounded-full p-0.5 hover:bg-emerald-200"
                      aria-label="Increase servings"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    onClick={handleAbandonSession}
                    className="rounded-full border border-rose-200 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    Abandon
                  </button>
                  <button
                    onClick={handleFinishCookingNow}
                    disabled={finishing}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {finishing ? "Finishing..." : "Finish Cooking"}
                  </button>
                </div>
              </div>

              {/* Overall Progress Bar */}
              <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-emerald-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {/* Mobile Tab Switcher */}
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-emerald-100/70 p-1.5 lg:hidden">
              <button
                onClick={() => setMobileTab("steps")}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  mobileTab === "steps"
                    ? "bg-white text-emerald-900 shadow-sm"
                    : "text-emerald-800"
                }`}
              >
                Steps ({currentStep + 1}/{detailedSteps.length})
              </button>
              <button
                onClick={() => setMobileTab("ingredients")}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  mobileTab === "ingredients"
                    ? "bg-white text-emerald-900 shadow-sm"
                    : "text-emerald-800"
                }`}
              >
                Ingredients ({checkedIngredients.length}/{detailedIngredients.length})
              </button>
              <button
                onClick={() => setMobileTab("timers")}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  mobileTab === "timers"
                    ? "bg-white text-emerald-900 shadow-sm"
                    : "text-emerald-800"
                }`}
              >
                Timers ({timers.length})
              </button>
            </div>

            {/* Main Cooking Grid */}
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left: Step-by-Step + Timers */}
              <div
                className={`space-y-5 lg:col-span-7 ${
                  mobileTab === "steps" ? "block" : "hidden lg:block"
                }`}
              >
                {/* Step Jump Pills */}
                <div className="flex flex-wrap gap-2">
                  {detailedSteps.map((st, idx) => {
                    const isDone = completedSteps.includes(idx);
                    const isActive = idx === currentStep;
                    return (
                      <button
                        key={st.step_number}
                        onClick={() => handleStepChange(idx)}
                        className={`flex h-9 min-w-[2.25rem] items-center justify-center gap-1 rounded-full px-3 text-xs font-bold transition ${
                          isActive
                            ? "bg-emerald-700 text-white shadow-md ring-2 ring-emerald-300"
                            : isDone
                            ? "bg-emerald-100 text-emerald-900"
                            : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {isDone && !isActive && <Check className="h-3.5 w-3.5" />}
                        <span>Step {st.step_number}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Prominent Current Step Card */}
                {activeStepObj && (
                  <motion.div
                    key={activeStepObj.step_number}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-md sm:p-8"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-emerald-100 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                        Step {activeStepObj.step_number} of {detailedSteps.length}
                      </span>

                      <button
                        onClick={() => toggleStepCompleted(currentStep)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          completedSteps.includes(currentStep)
                            ? "bg-emerald-600 text-white"
                            : "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {completedSteps.includes(currentStep) ? "Completed" : "Mark Done"}
                      </button>
                    </div>

                    <h2 className="mt-4 text-2xl font-extrabold text-slate-900 sm:text-3xl">
                      {activeStepObj.title}
                    </h2>
                    <p className="mt-4 text-lg leading-relaxed text-slate-700 sm:text-xl">
                      {activeStepObj.instruction}
                    </p>

                    {activeStepObj.timer_seconds && (
                      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                        <div className="flex items-center gap-2.5 text-amber-950">
                          <Timer className="h-5 w-5 text-amber-600" />
                          <div>
                            <p className="text-sm font-bold">
                              Suggested Timer: {formatDuration(activeStepObj.timer_seconds)}
                            </p>
                            <p className="text-xs text-amber-800">
                              {activeStepObj.timer_label || activeStepObj.title}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() =>
                            addTimer(
                              activeStepObj.timer_label || `Step ${activeStepObj.step_number}`,
                              activeStepObj.timer_seconds || 60
                            )
                          }
                          className="rounded-full bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-700"
                        >
                          Start Step Timer
                        </button>
                      </div>
                    )}

                    {/* Previous / Next Navigation */}
                    <div className="mt-8 flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
                      <button
                        onClick={() => handleStepChange(currentStep - 1)}
                        disabled={currentStep === 0}
                        className="flex-1 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                      >
                        Previous Step
                      </button>
                      {currentStep < detailedSteps.length - 1 ? (
                        <button
                          onClick={handleNextStep}
                          className="flex-1 rounded-2xl bg-emerald-700 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800"
                        >
                          Complete &amp; Next Step
                        </button>
                      ) : (
                        <button
                          onClick={handleFinishCookingNow}
                          disabled={finishing}
                          className="flex-1 rounded-2xl bg-emerald-700 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60"
                        >
                          {finishing ? "Finishing..." : "Finish Dish"}
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </div>

              {/* Right: Ingredient Checklist + Timers */}
              <div className="space-y-5 lg:col-span-5">
                {/* Timers Panel */}
                <div
                  className={`rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm ${
                    mobileTab === "timers" ? "block" : "hidden lg:block"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                      <Timer className="h-5 w-5 text-emerald-700" />
                      Cooking Timers
                    </h3>
                    <span className="text-xs font-semibold text-slate-500">
                      {timers.filter((t) => t.running).length} active
                    </span>
                  </div>

                  {/* Add Custom Timer */}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={customTimerLabel}
                      onChange={(e) => setCustomTimerLabel(e.target.value)}
                      placeholder="Label (e.g. Simmer)"
                      className="min-w-[120px] flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    />
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={customTimerMins}
                      onChange={(e) => setCustomTimerMins(e.target.value)}
                      className="w-16 rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-emerald-500"
                      aria-label="Minutes"
                    />
                    <button
                      onClick={() => {
                        const mins = Math.max(1, Number(customTimerMins) || 5);
                        addTimer(customTimerLabel.trim() || `${mins}m Timer`, mins * 60);
                        setCustomTimerLabel("");
                      }}
                      className="rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      + Add
                    </button>
                  </div>

                  {timers.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">
                      No timers running yet. Add a custom timer or use a step timer.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {timers.map((t) => (
                        <div
                          key={t.id}
                          className={`flex items-center justify-between rounded-2xl border p-3 ${
                            t.remaining_seconds === 0
                              ? "border-amber-300 bg-amber-50"
                              : "border-slate-200 bg-slate-50"
                          }`}
                        >
                          <div>
                            <p className="text-xs font-semibold text-slate-700">{t.label}</p>
                            <p className="font-mono text-xl font-extrabold text-slate-900">
                              {formatDuration(t.remaining_seconds)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => toggleTimerRunning(t.id)}
                              className="rounded-full bg-white p-2 text-emerald-700 shadow-sm hover:bg-emerald-50"
                              aria-label={t.running ? "Pause timer" : "Start timer"}
                            >
                              {t.running ? (
                                <Pause className="h-4 w-4" />
                              ) : (
                                <Play className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              onClick={() => resetTimer(t.id)}
                              className="rounded-full bg-white p-2 text-slate-600 shadow-sm hover:bg-slate-100"
                              aria-label="Reset timer"
                            >
                              <RotateCcw className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => removeTimer(t.id)}
                              className="rounded-full bg-white p-2 text-rose-600 shadow-sm hover:bg-rose-50"
                              aria-label="Delete timer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Ingredient Checklist */}
                <div
                  className={`rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm ${
                    mobileTab === "ingredients" ? "block" : "hidden lg:block"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                      <ListChecks className="h-5 w-5 text-emerald-700" />
                      Ingredient Checklist
                    </h3>
                    <span className="text-xs font-semibold text-slate-500">
                      {checkedIngredients.length}/{detailedIngredients.length} ready
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    {detailedIngredients.map((ing) => {
                      const checked = checkedIngredients.includes(ing.name);
                      return (
                        <button
                          key={ing.name}
                          onClick={() => toggleIngredientChecked(ing.name)}
                          className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                            checked
                              ? "border-emerald-300 bg-emerald-50/70 opacity-75"
                              : ing.expiring_soon
                              ? "border-amber-200 bg-amber-50/60"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                                checked
                                  ? "border-emerald-600 bg-emerald-600 text-white"
                                  : "border-slate-300 bg-white"
                              }`}
                            >
                              {checked && <Check className="h-3.5 w-3.5" />}
                            </span>
                            <div>
                              <p
                                className={`text-sm font-semibold ${
                                  checked ? "line-through text-slate-500" : "text-slate-900"
                                }`}
                              >
                                {ing.name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {formatQuantity(ing.quantity)} {ing.unit}
                              </p>
                            </div>
                          </div>

                          {ing.expiring_soon ? (
                            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              Expiring Soon
                            </span>
                          ) : ing.in_pantry ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Pantry
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              Need
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* ===================== COOKING COMPLETION SCREEN ===================== */
          <div className="mx-auto max-w-2xl space-y-6 rounded-3xl border border-emerald-200 bg-white p-6 text-center shadow-md sm:p-10">
            <div className="mx-auto h-44 w-full max-w-sm overflow-hidden rounded-3xl bg-emerald-50 shadow-sm">
              <img
                src={recipe.image_url || "/recipe-fallback.svg"}
                alt={recipe.name}
                onError={(e) => {
                  e.currentTarget.src = "/recipe-fallback.svg";
                }}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Cooking Complete
              </span>
              <h1 className="font-display text-3xl font-extrabold text-slate-900">
                Great job cooking {recipe.name}!
              </h1>
              <p className="text-sm text-slate-600">
                Your dish has been saved to your Cooking History. Enjoy your meal!
              </p>
            </div>

            {/* Skip / Direct Navigation Options */}
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-700 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800"
              >
                Skip &amp; Go to Dashboard
              </Link>
              <Link
                href="/recipes"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-emerald-300 bg-emerald-50 px-6 py-3 text-sm font-bold text-emerald-900 transition hover:bg-emerald-100"
              >
                Skip &amp; Back to Recipes
              </Link>
            </div>

            {/* Optional Pantry Inventory Update */}
            {(recipe.matched_inventory_items || []).length > 0 && (
              <div className="border-t border-slate-100 pt-5 text-left">
                <button
                  type="button"
                  onClick={() => setShowOptionalInventoryUpdate((v) => !v)}
                  className="mx-auto flex items-center gap-2 text-xs font-bold text-emerald-800 hover:underline"
                >
                  {showOptionalInventoryUpdate
                    ? "Hide Optional Inventory Update"
                    : "Optional: Update Pantry Inventory Quantities"}
                </button>

                {inventoryUpdatedMsg && (
                  <p className="mt-2 text-center text-xs font-bold text-emerald-700">
                    {inventoryUpdatedMsg}
                  </p>
                )}

                {showOptionalInventoryUpdate && (
                  <div className="mt-4 space-y-3 rounded-2xl bg-slate-50 p-4">
                    <p className="text-xs text-slate-600">
                      Optionally adjust how much of each matched ingredient you used:
                    </p>
                    {(recipe.matched_inventory_items || []).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3"
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-900">{item.name}</p>
                          <p className="text-xs text-slate-500">
                            Available: {item.quantity} {item.unit} ({item.expiry_label})
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={item.quantity}
                            step="0.25"
                            value={usedQuantities[item.id] ?? "0"}
                            onChange={(e) =>
                              setUsedQuantities((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="w-20 rounded-xl border border-slate-300 px-2.5 py-1.5 text-sm font-semibold outline-none focus:border-emerald-600"
                          />
                          <span className="text-xs text-slate-500">{item.unit}</span>
                        </div>
                      </div>
                    ))}
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowOptionalInventoryUpdate(false)}
                        className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                      >
                        Skip
                      </button>
                      <button
                        type="button"
                        onClick={handleOptionalInventorySubmit}
                        disabled={finishing}
                        className="rounded-full bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        Save Inventory Update
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile Sticky Start Interactive Cooking Bar (Details mode only) */}
      {mode === "details" && (
        <div className="fixed inset-x-4 bottom-20 z-30 lg:hidden">
          <button
            onClick={handleStartCooking}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-emerald-700 px-6 py-3.5 text-sm font-bold text-white shadow-xl transition hover:bg-emerald-800"
          >
            <ChefHat className="h-5 w-5" />
            {session ? "Resume Interactive Cooking" : "Start Interactive Cooking"}
          </button>
        </div>
      )}

      {/* Bottom-Right Floating AI Cooking Chatbot */}
      <div className="fixed bottom-20 right-4 z-40 flex flex-col items-end lg:bottom-6 lg:right-6">
        <AnimatePresence>
          {chatOpen && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.95 }}
              className="mb-3 flex h-[430px] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between bg-emerald-700 px-4 py-3 text-white">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" />
                  <span className="text-sm font-bold">Cooking AI Assistant</span>
                </div>
                <button
                  onClick={() => setChatOpen(false)}
                  className="rounded-full p-1 hover:bg-emerald-600"
                  aria-label="Close cooking assistant"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
                {chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${
                        msg.role === "user"
                          ? "bg-emerald-700 text-white"
                          : "bg-slate-100 text-slate-800"
                      }`}
                    >
                      {msg.imagePreview && (
                        <img
                          src={msg.imagePreview}
                          alt="Uploaded cooking reference"
                          className="mb-2 max-h-32 rounded-xl object-cover"
                        />
                      )}
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                    </div>
                  </div>
                ))}
                {chatSending && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Thinking...
                  </div>
                )}
              </div>

              {chatImagePreview && (
                <div className="flex items-center justify-between border-t border-slate-100 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
                  <span>Photo attached</span>
                  <button
                    onClick={() => {
                      setChatImageFile(null);
                      setChatImagePreview(null);
                    }}
                    className="font-bold text-rose-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 border-t border-slate-100 p-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleChatImageUpload}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-full bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100"
                  title="Upload cooking photo"
                >
                  <Camera className="h-4 w-4" />
                </button>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSendChat();
                  }}
                  placeholder="Ask about swaps or upload photo..."
                  className="flex-1 rounded-full border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-emerald-600"
                />
                <button
                  onClick={handleSendChat}
                  disabled={chatSending}
                  className="rounded-full bg-emerald-700 p-2 text-white hover:bg-emerald-800 disabled:opacity-50"
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          onClick={() => setChatOpen((o) => !o)}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700 text-white shadow-lg transition hover:scale-105 hover:bg-emerald-800"
          aria-label="Open Cooking AI Assistant"
        >
          <MessageCircle className="h-6 w-6" />
        </button>
      </div>
    </AppShell>
  );
}
