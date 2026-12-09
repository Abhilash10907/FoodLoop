"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  backendReachable: boolean;
  googleConfigured: boolean;
  googleClientId: string | null;
  refreshUser: () => Promise<void>;
  loginWithGoogleCredential: (credential: string) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendReachable, setBackendReachable] = useState(true);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    try {
      const [meRes, cfgRes] = await Promise.allSettled([
        api.auth.me(),
        api.auth.getConfig(),
      ]);
      if (meRes.status === "fulfilled") {
        setUser(meRes.value.user);
      } else {
        setUser(null);
      }
      if (cfgRes.status === "fulfilled") {
        setBackendReachable(true);
        setGoogleConfigured(cfgRes.value.google_configured);
        setGoogleClientId(
          cfgRes.value.google_client_id ||
            process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
            null
        );
      } else {
        setBackendReachable(false);
        const envClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || null;
        setGoogleClientId(envClientId);
        setGoogleConfigured(false);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const loginWithGoogleCredential = useCallback(async (credential: string) => {
    const res = await api.auth.googleLogin(credential);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await api.auth.logout();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        backendReachable,
        googleConfigured,
        googleClientId,
        refreshUser,
        loginWithGoogleCredential,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
