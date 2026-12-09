import Link from "next/link";
import { FoodLoopLogo } from "@/components/FoodIllustrations";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-[var(--bg-cream)]">
      <FoodLoopLogo className="w-16 h-16 mb-4" />
      <h1 className="font-display text-4xl font-bold text-emerald-950 dark:text-white">
        Page Not Found
      </h1>
      <p className="mt-2 text-sm text-[var(--text-muted)] max-w-md">
        We could not find that page in your FoodLoop kitchen.
      </p>
      <Link
        href="/"
        className="mt-6 px-6 py-3 rounded-full bg-emerald-900 text-white font-bold text-sm hover:bg-emerald-800"
      >
        Back to FoodLoop
      </Link>
    </div>
  );
}
