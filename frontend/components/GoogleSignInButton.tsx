"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, ServerOff } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { API_BASE_URL } from "@/lib/api";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            opts: Record<string, string | number>
          ) => void;
        };
      };
    };
  }
}

export function GoogleSignInButton({ onSuccess }: { onSuccess?: () => void }) {
  const {
    backendReachable,
    googleConfigured,
    googleClientId,
    loginWithGoogleCredential,
  } = useAuth();
  const router = useRouter();
  const btnRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!backendReachable || !googleConfigured || !googleClientId) return;

    const initGsi = () => {
      if (!window.google || !btnRef.current) return;
      btnRef.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          if (!response.credential) {
            setError("Google did not return a valid credential.");
            return;
          }
          setSubmitting(true);
          setError(null);
          try {
            await loginWithGoogleCredential(response.credential);
            if (onSuccess) onSuccess();
            else router.push("/dashboard");
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : "Failed to sign in with Google."
            );
          } finally {
            setSubmitting(false);
          }
        },
      });

      window.google.accounts.id.renderButton(btnRef.current, {
        theme: "outline",
        size: "large",
        shape: "pill",
        text: "continue_with",
        width: 280,
      });
    };

    if (window.google?.accounts?.id) {
      initGsi();
      return;
    }

    const existingScript = document.getElementById("google-gsi-script");
    if (existingScript) {
      existingScript.addEventListener("load", initGsi);
      return () => existingScript.removeEventListener("load", initGsi);
    }

    const script = document.createElement("script");
    script.id = "google-gsi-script";
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.body.appendChild(script);
  }, [
    backendReachable,
    googleConfigured,
    googleClientId,
    loginWithGoogleCredential,
    onSuccess,
    router,
  ]);

  if (!backendReachable) {
    return (
      <div className="rounded-2xl border border-red-300 bg-red-50 dark:bg-red-950/40 dark:border-red-800 p-4 text-left text-sm text-red-900 dark:text-red-200 max-w-md">
        <div className="flex items-start gap-2.5">
          <ServerOff className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Backend Server Not Reachable</p>
            <p className="mt-1 text-xs leading-relaxed opacity-90">
              Cannot connect to the FoodLoop API at{" "}
              <code className="font-mono bg-red-100 dark:bg-red-900 px-1 rounded">
                {API_BASE_URL}
              </code>
              . Start the backend first by running{" "}
              <code className="font-mono bg-red-100 dark:bg-red-900 px-1 rounded">
                npm run dev
              </code>{" "}
              inside the <code className="font-mono">backend/</code> folder.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!googleConfigured || !googleClientId) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-700 p-4 text-left text-sm text-amber-900 dark:text-amber-200 max-w-md">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Google OAuth Not Configured</p>
            <p className="mt-1 text-xs leading-relaxed opacity-90">
              Set a valid{" "}
              <code className="font-mono bg-amber-100 dark:bg-amber-900 px-1 rounded">
                GOOGLE_CLIENT_ID
              </code>{" "}
              in{" "}
              <code className="font-mono bg-amber-100 dark:bg-amber-900 px-1 rounded">
                backend/.env
              </code>{" "}
              and{" "}
              <code className="font-mono bg-amber-100 dark:bg-amber-900 px-1 rounded">
                NEXT_PUBLIC_GOOGLE_CLIENT_ID
              </code>{" "}
              in{" "}
              <code className="font-mono bg-amber-100 dark:bg-amber-900 px-1 rounded">
                frontend/.env.local
              </code>{" "}
              to enable Google Sign-In.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      {submitting ? (
        <div className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-emerald-100 text-emerald-900 font-medium text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          Signing you in...
        </div>
      ) : (
        <div ref={btnRef} className="min-h-[44px]" />
      )}
      {error && (
        <p className="text-xs text-red-600 dark:text-red-400 font-medium text-center max-w-xs">
          {error}
        </p>
      )}
    </div>
  );
}
