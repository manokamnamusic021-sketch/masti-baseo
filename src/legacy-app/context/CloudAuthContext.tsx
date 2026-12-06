import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import type { User } from "../types.js";
import { fetchWithOriginFallback } from "../utils/apiUrl.js";

export interface AuthActionResult {
  success: boolean;
  error?: string;
  pendingConfirmation?: boolean;
  recoveredAccount?: boolean;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthActionResult>;
  register: (name: string, email: string, password: string) => Promise<AuthActionResult>;
  recoverDeletedFirebaseAccount: (email: string, newPassword: string, name?: string) => Promise<AuthActionResult>;
  sendPasswordReset: (email: string) => Promise<AuthActionResult>;
  signInWithFirebaseGoogle: () => Promise<AuthActionResult>;
  updateSessionUser: (updatedUser: User, nextToken?: string) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

type AuthApiResponse = {
  success?: boolean;
  user?: User;
  error?: string;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function readAuthResponse(response: Response): Promise<AuthApiResponse> {
  try {
    return (await response.json()) as AuthApiResponse;
  } catch {
    return { success: false, error: `Server returned HTTP ${response.status}` };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const persistSession = useCallback((authToken: string, sessionUser: User) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("mb_token", authToken);
      window.localStorage.setItem("mb_user", JSON.stringify(sessionUser));
      if (sessionUser.apiKey) {
        window.localStorage.setItem("mb_api_key", sessionUser.apiKey);
      } else {
        window.localStorage.removeItem("mb_api_key");
      }
    }
    setToken(authToken);
    setUser(sessionUser);
  }, []);

  const clearSession = useCallback((clearApiKey = true) => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("mb_token");
      window.localStorage.removeItem("mb_user");
      if (clearApiKey) window.localStorage.removeItem("mb_api_key");
    }
    setToken(null);
    setUser(null);
  }, []);

  const fetchCurrentUserStatus = useCallback(
    async (authToken: string, silent = false): Promise<"ok" | "unauthorized" | "error"> => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return "error";
      try {
        const savedApiKey = typeof window !== "undefined" ? window.localStorage.getItem("mb_api_key") : null;
        const response = await fetchWithOriginFallback("/api/auth/me", {
          headers: {
            Authorization: `Bearer ${authToken}`,
            ...(savedApiKey ? { "x-api-key": savedApiKey } : {}),
          },
        });
        const payload = await readAuthResponse(response);
        if (response.ok && payload.success && payload.user) {
          persistSession(authToken, payload.user);
          return "ok";
        }
        if (response.status === 401 || response.status === 403) return "unauthorized";
        if (!silent) console.warn("Account details could not be loaded:", payload.error || response.statusText);
      } catch (error) {
        if (!silent) console.warn("Account details could not be loaded:", error);
      }
      return "error";
    },
    [persistSession],
  );

  useEffect(() => {
    let active = true;

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.access_token) {
        if (typeof window !== "undefined") {
          window.localStorage.setItem("mb_token", session.access_token);
        }
        setToken(session.access_token);
        queueMicrotask(() => {
          if (active) void fetchCurrentUserStatus(session.access_token, true);
        });
      } else if (event === "SIGNED_OUT") {
        clearSession(true);
      }
    });

    const initialize = async () => {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (!active) return;
        if (!sessionError && sessionData.session) {
          const { data: userData, error: userError } = await supabase.auth.getUser();
          if (!userError && userData.user) {
            const authToken = sessionData.session.access_token;
            setToken(authToken);
            if (typeof window !== "undefined") window.localStorage.setItem("mb_token", authToken);
            const status = await fetchCurrentUserStatus(authToken, true);
            if (status === "unauthorized" && active) setUser(null);
          } else {
            clearSession(true);
            await supabase.auth.signOut();
          }
        } else {
          const apiKey = typeof window !== "undefined" ? window.localStorage.getItem("mb_api_key") : null;
          if (apiKey) {
            setToken(apiKey);
            await fetchCurrentUserStatus(apiKey, true);
          } else {
            clearSession(false);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void initialize();
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [clearSession, fetchCurrentUserStatus]);

  const login = async (email: string, password: string): Promise<AuthActionResult> => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) return { success: false, error: error.message };
    if (!data.session) return { success: false, error: "Your sign-in session could not be started." };
    const status = await fetchCurrentUserStatus(data.session.access_token);
    return status === "ok"
      ? { success: true }
      : { success: false, error: "Signed in, but your MastiBase account could not be loaded. Please try again." };
  };

  const register = async (name: string, email: string, password: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim() || cleanEmail.split("@")[0] || "Masti Creator";
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { name: cleanName },
        ...(typeof window !== "undefined" ? { emailRedirectTo: window.location.origin } : {}),
      },
    });
    if (error) return { success: false, error: error.message };
    if (!data.session) return { success: true, pendingConfirmation: true };
    const status = await fetchCurrentUserStatus(data.session.access_token);
    return status === "ok"
      ? { success: true }
      : { success: false, error: "Account created, but your MastiBase account could not be loaded." };
  };

  const sendPasswordReset = async (email: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return { success: false, error: "Enter your email address first." };
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return error ? { success: false, error: error.message } : { success: true };
  };

  const recoverDeletedFirebaseAccount = async (
    email: string,
    _newPassword: string,
    _name?: string,
  ): Promise<AuthActionResult> => sendPasswordReset(email);

  const signInWithFirebaseGoogle = async (): Promise<AuthActionResult> => {
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
      extraParams: { prompt: "select_account" },
    });
    if (result.error) return { success: false, error: result.error.message };
    if (result.redirected) return { success: true };

    const { data: sessionData, error } = await supabase.auth.getSession();
    if (error || !sessionData.session) {
      return { success: false, error: error?.message || "Google sign-in did not return a session." };
    }
    const status = await fetchCurrentUserStatus(sessionData.session.access_token);
    return status === "ok"
      ? { success: true }
      : { success: false, error: "Signed in, but your MastiBase account could not be loaded." };
  };

  const updateSessionUser = (updatedUser: User, nextToken?: string) => {
    void nextToken;
    if (typeof window !== "undefined") {
      window.localStorage.setItem("mb_user", JSON.stringify(updatedUser));
      if (updatedUser.apiKey) window.localStorage.setItem("mb_api_key", updatedUser.apiKey);
    }
    setUser(updatedUser);
  };

  const logout = () => {
    clearSession(true);
    void supabase.auth.signOut();
  };

  const refreshUser = async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { data: userData, error } = await supabase.auth.getUser();
      if (!error && userData.user) {
        await fetchCurrentUserStatus(sessionData.session.access_token, true);
      }
      return;
    }
    const apiKey = typeof window !== "undefined" ? window.localStorage.getItem("mb_api_key") : null;
    if (apiKey) await fetchCurrentUserStatus(apiKey, true);
  };

  const isAdmin = user?.role === "admin";
  const isAuthenticated = Boolean(user && token);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated,
        isAdmin,
        loading,
        login,
        register,
        recoverDeletedFirebaseAccount,
        sendPasswordReset,
        signInWithFirebaseGoogle,
        updateSessionUser,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};