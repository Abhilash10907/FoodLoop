"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BellRing,
  Camera,
  ChefHat,
  Clock,
  HeartHandshake,
  Leaf,
  Moon,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  FloatingFoodBackdrop,
  FoodLoopLogo,
  HappyAvocado,
  HappyMilkCarton,
  HappyTomato,
} from "@/components/FoodIllustrations";
import { AnimatedCounter } from "@/components/AnimatedCounter";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";

const FEATURES = [
  {
    title: "Automatic Expiry Tracking",
    desc: "Color-coded freshness badges (Fresh, Expiring Soon, Expired) and daily reminders so nothing hides in the back of your fridge.",
    icon: Clock,
    color: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300",
  },
  {
    title: "Smart Label & Barcode Scanning",
    desc: "Snap a photo of any packaged label to extract EXP / Use By dates with OCR, or scan retail & GS1 barcodes with your phone camera.",
    icon: Camera,
    color: "bg-lime-100 text-lime-800 dark:bg-lime-900/60 dark:text-lime-300",
  },
  {
    title: "Expiry-First Recipe Ideas",
    desc: "Get instant Indian & everyday recipes matched to ingredients you already own—prioritising items about to expire.",
    icon: ChefHat,
    color: "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300",
  },
  {
    title: "Community Food Sharing",
    desc: "List safe, unspoiled surplus food for neighbours and local community members to reserve and collect before it goes to waste.",
    icon: HeartHandshake,
    color: "bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300",
  },
];

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Scan or Add Your Groceries",
    text: "Photograph a label, scan a barcode, or type in items in seconds with mobile-friendly forms.",
  },
  {
    step: "02",
    title: "Get Timely Freshness Alerts",
    text: "FoodLoop calculates remaining shelf life automatically and highlights what needs attention today.",
  },
  {
    step: "03",
    title: "Cook It or Share It",
    text: "Turn expiring ingredients into delicious meals or list safe surplus food on the community board.",
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const { dark, toggleDark } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-cream)] text-[var(--text-primary)]">
      {/* Navbar */}
      <header className="sticky top-0 z-30 bg-[var(--bg-cream)]/85 backdrop-blur-md border-b border-[var(--border-soft)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <FoodLoopLogo className="w-8 h-8 sm:w-9 sm:h-9" />
            <span className="font-display text-xl sm:text-2xl font-bold text-emerald-900 dark:text-emerald-300">
              FoodLoop
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={toggleDark}
              aria-label="Toggle theme"
              className="p-2 sm:p-2.5 rounded-full bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-200 hover:scale-105 transition-transform"
            >
              {dark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              href={user ? "/dashboard" : "/login"}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white font-semibold text-xs sm:text-sm shadow-sm transition-all dark:bg-emerald-500 dark:text-emerald-950 whitespace-nowrap"
            >
              {user ? "Dashboard" : "Get Started"}
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 sm:pt-20 sm:pb-28">
        <FloatingFoodBackdrop />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="text-center lg:text-left"
            >
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--bg-mint)] text-emerald-900 dark:text-emerald-200 text-xs font-bold uppercase tracking-wider mb-6">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                Smart Kitchen & Community Sharing
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-emerald-950 dark:text-white leading-[1.1]">
                Your Food Deserves a{" "}
                <span className="text-emerald-600 dark:text-emerald-400">
                  Second Chance.
                </span>
              </h1>

              <p className="mt-6 text-lg sm:text-xl text-[var(--text-muted)] max-w-xl mx-auto lg:mx-0 leading-relaxed">
                Track expiry dates, discover recipes and share surplus food.
                Make every meal count.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4">
                <Link
                  href={user ? "/dashboard" : "/login"}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-base shadow-lg shadow-emerald-900/20 hover:-translate-y-0.5 transition-all dark:bg-emerald-500 dark:text-emerald-950"
                >
                  Get Started
                  <ArrowRight className="w-5 h-5" />
                </Link>
                <a
                  href="#features"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 rounded-full bg-[var(--bg-card)] border-2 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 font-bold text-base hover:bg-[var(--bg-mint)] transition-all"
                >
                  Explore Features
                </a>
              </div>
            </motion.div>

            {/* Hero Illustration Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="relative"
            >
              <div className="rounded-3xl bg-gradient-to-br from-emerald-100 via-mint-50 to-amber-50 dark:from-emerald-950 dark:to-emerald-900/40 p-4 sm:p-8 border border-emerald-200/80 dark:border-emerald-800 shadow-xl">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="rounded-2xl bg-[var(--bg-card)] p-4 shadow-sm border border-[var(--border-soft)] flex flex-col items-center text-center">
                    <HappyAvocado className="w-14 h-14 sm:w-16 sm:h-16 mb-2" />
                    <span className="font-display font-bold text-sm">Avocados</span>
                    <span className="mt-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                      Expires in 5 days
                    </span>
                  </div>
                  <div className="rounded-2xl bg-[var(--bg-card)] p-4 shadow-sm border border-[var(--border-soft)] flex flex-col items-center text-center">
                    <HappyTomato className="w-14 h-14 sm:w-16 sm:h-16 mb-2" />
                    <span className="font-display font-bold text-sm">Fresh Tomatoes</span>
                    <span className="mt-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                      Expires tomorrow
                    </span>
                  </div>
                  <div className="sm:col-span-2 rounded-2xl bg-[var(--bg-card)] p-4 shadow-sm border border-[var(--border-soft)] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <HappyMilkCarton className="w-12 h-12 shrink-0" />
                      <div>
                        <p className="font-display font-bold text-sm">
                          Smart Suggestion
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          Cook <span className="font-semibold text-emerald-700 dark:text-emerald-300">Spiced Tomato Rice</span> using your expiring tomatoes!
                        </p>
                      </div>
                    </div>
                    <ChefHat className="w-6 h-6 text-emerald-600 shrink-0" />
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Impact Counters */}
      <section className="py-10 bg-[var(--bg-mint)]/60 border-y border-[var(--border-soft)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          <div>
            <p className="font-display text-3xl sm:text-4xl font-bold text-emerald-900 dark:text-emerald-300">
              <AnimatedCounter value={30} suffix="%" />
            </p>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
              Global food wasted annually
            </p>
          </div>
          <div>
            <p className="font-display text-3xl sm:text-4xl font-bold text-emerald-900 dark:text-emerald-300">
              <AnimatedCounter value={3} suffix=" Days" />
            </p>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
              Early smart alert window
            </p>
          </div>
          <div>
            <p className="font-display text-3xl sm:text-4xl font-bold text-emerald-900 dark:text-emerald-300">
              <AnimatedCounter value={12} suffix="+" />
            </p>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
              Curated quick recipes
            </p>
          </div>
          <div>
            <p className="font-display text-3xl sm:text-4xl font-bold text-emerald-900 dark:text-emerald-300">
              <AnimatedCounter value={100} suffix="%" />
            </p>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
              Free community sharing
            </p>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-emerald-950 dark:text-white">
              Everything You Need to Beat Food Waste
            </h2>
            <p className="mt-3 text-[var(--text-muted)]">
              Designed for busy kitchens and mobile-first scanning, from pantry entry to community sharing.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {FEATURES.map((feat, idx) => {
              const Icon = feat.icon;
              return (
                <motion.div
                  key={feat.title}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.4, delay: idx * 0.08 }}
                  className="rounded-3xl bg-[var(--bg-card)] p-6 border border-[var(--border-soft)] shadow-sm hover:shadow-md hover:-translate-y-1 transition-all"
                >
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${feat.color}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="font-display text-xl font-bold mb-2">{feat.title}</h3>
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed">{feat.desc}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-16 bg-[var(--bg-mint)]/40 border-t border-[var(--border-soft)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-xl mx-auto mb-12">
            <h2 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
              How FoodLoop Works
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {HOW_IT_WORKS.map((item) => (
              <div
                key={item.step}
                className="rounded-3xl bg-[var(--bg-card)] p-6 border border-[var(--border-soft)] shadow-sm"
              >
                <span className="inline-block font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 mb-2">
                  {item.step}
                </span>
                <h3 className="font-display text-xl font-bold mb-2">{item.title}</h3>
                <p className="text-sm text-[var(--text-muted)] leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 text-center">
            <Link
              href={user ? "/dashboard" : "/login"}
              className="inline-flex items-center gap-2 px-8 py-4 rounded-full bg-emerald-900 hover:bg-emerald-800 text-white font-bold shadow-md transition-all dark:bg-emerald-500 dark:text-emerald-950"
            >
              <BellRing className="w-5 h-5" />
              Start Saving Food Today
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto py-8 border-t border-[var(--border-soft)] bg-[var(--bg-card)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[var(--text-muted)]">
          <div className="flex items-center gap-2">
            <Leaf className="w-4 h-4 text-emerald-600" />
            <span className="font-display font-bold text-emerald-900 dark:text-emerald-300">
              FoodLoop
            </span>
            <span>— Community Food Waste Reduction Platform</span>
          </div>
          <p className="text-xs">
            Built with Next.js, Flask & SQLite. Make every meal count.
          </p>
        </div>
      </footer>
    </div>
  );
}
