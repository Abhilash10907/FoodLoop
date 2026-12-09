"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { FoodLoopLogo, HappyAvocado } from "@/components/FoodIllustrations";

export default function LoginPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace("/dashboard");
    }
  }, [loading, user, router]);

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-12 bg-[var(--bg-cream)]">
      <div className="w-full max-w-md rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] shadow-xl p-8 text-center">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-emerald-700 mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Home
        </Link>

        <div className="flex justify-center mb-4">
          <div className="relative">
            <FoodLoopLogo className="w-16 h-16" />
            <HappyAvocado className="w-10 h-10 absolute -right-5 -bottom-2" />
          </div>
        </div>

        <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white">
          Welcome to FoodLoop
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Sign in with your Google account to track your pantry, scan food labels, and share surplus food safely.
        </p>

        <div className="mt-8 flex justify-center">
          <GoogleSignInButton />
        </div>

        <div className="mt-8 pt-6 border-t border-[var(--border-soft)] flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Your pantry inventory is private and protected by HTTP-only sessions.</span>
        </div>
      </div>
    </div>
  );
}
