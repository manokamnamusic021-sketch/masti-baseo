import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  analyticsPromise,
  auth,
  firebasePersistenceReady,
  googleProvider,
} from "@/lib/firebase";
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
  token?: string;
  user?: User;
  recoveredAccount?: boolean;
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

function formatFirebaseAuthError(error: unknown, fallback: string): string {
  const code = typeof error === "object" && error !== null && "code" in error
    ? String((error as { code?: unknown }).code || "")
    : "";
  const message = error instanceof Error ? error.message : String(error || "");

  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-disabled":
      return "This Firebase account has been disabled.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Invalid email or password.";
    case "auth/email-already-in-use":
      return "An account with this email already exists in Firebase. Please sign in instead.";
    case "auth/weak-password":
      return "Password must be at least 6 characters long.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error while contacting Firebase Authentication.";
    case "auth/popup-closed-by-user":
      return "Google sign-in popup was closed before completing.";
    case "auth/popup-blocked":
      return "Popup was blocked by your browser. Please allow popups for this site.";
    case "auth/unauthorized-domain":
      return `This domain (${typeof window !== "undefined" ? window.location.hostname : ""}) is not authorized in Firebase Console → Authentication → Settings → Authorized domains.`;
    case "auth/operation-not-allowed":
      return "Email/Password or Google sign-in is not enabled in Firebase Console → Authentication → Sign-in method.";
    default:
      return message || fallback;
  }
}

const EXPLICIT_LOGOUT_KEY = "mb_explicit_logout";

function readInitialSession(): { user: User | null; token: string | null } {
  if (typeof window === "undefined") return { user: null, token: null };
  try {
    if (window.localStorage.getItem(EXPLICIT_LOGOUT_KEY) === "1") {
      return { user: null, token: null };
    }
    const rawUser = window.localStorage.getItem("mb_user");
    const savedToken = window.localStorage.getItem("mb_token") || window.localStorage.getItem("mb_api_key");
    if (rawUser && savedToken) {
      const parsedUser = JSON.parse(rawUser) as User;
      if (parsedUser && typeof parsedUser === "object" && parsedUser.id) {
        return { user: parsedUser, token: savedToken };
      }
    }
  } catch {
    // Ignore malformed cached session
  }
  return { user: null, token: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const initialSession = readInitialSession();
  const [user, setUser] = useState<User | null>(initialSession.user);
  const [token, setToken] = useState<string | null>(initialSession.token);
  const [loading, setLoading] = useState(() => !Boolean(initialSession.user && initialSession.token));
  const explicitAuthInProgressRef = useRef(false);

  const persistSession = useCallback((authToken: string, sessionUser: User) => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(EXPLICIT_LOGOUT_KEY);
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

  const syncFirebaseUserWithBackend = useCallback(
    async (
      firebaseUser: FirebaseUser,
      overrideName?: string,
      forceRefreshToken = false,
    ): Promise<AuthActionResult & { user?: User; token?: string }> => {
      try {
        const firebaseIdToken = await firebaseUser.getIdToken(forceRefreshToken);
        const response = await fetchWithOriginFallback("/api/auth/firebase-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firebaseIdToken,
            firebaseUid: firebaseUser.uid,
            email: firebaseUser.email || undefined,
            name: overrideName || firebaseUser.displayName || undefined,
            avatarUrl: firebaseUser.photoURL || undefined,
            phoneNumber: firebaseUser.phoneNumber || undefined,
          }),
        });
        const payload = await readAuthResponse(response);
        if (response.ok && payload.success && payload.user) {
          const authToken = payload.token || firebaseIdToken;
          persistSession(authToken, payload.user);
          return {
            success: true,
            ...(payload.recoveredAccount !== undefined ? { recoveredAccount: payload.recoveredAccount } : {}),
            user: payload.user,
            token: authToken,
          };
        }
        return {
          success: false,
          error: payload.error || "Could not sync Firebase account with MastiBase.",
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : "Failed to contact MastiBase server.",
        };
      }
    },
    [persistSession],
  );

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
          persistSession(payload.token || authToken, payload.user);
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
    let unsubscribe = () => {};

    void analyticsPromise;

    const initialize = async () => {
      try {
        await firebasePersistenceReady;
        await getRedirectResult(auth).catch(() => null);
      } catch {
        // Ignore persistence / redirect initialization warnings
      }

      if (!active) return;

      unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
        if (!active) return;
        if (explicitAuthInProgressRef.current) return;
        const wasExplicitlyLoggedOut =
          typeof window !== "undefined" && window.localStorage.getItem(EXPLICIT_LOGOUT_KEY) === "1";
        if (wasExplicitlyLoggedOut) {
          if (active) setLoading(false);
          return;
        }
        if (firebaseUser) {
          void (async () => {
            const syncResult = await syncFirebaseUserWithBackend(firebaseUser);
            if (!syncResult.success && active) {
              const savedToken = typeof window !== "undefined" ? window.localStorage.getItem("mb_token") : null;
              if (savedToken) {
                await fetchCurrentUserStatus(savedToken, true);
              }
            }
            if (active) setLoading(false);
          })();
        } else {
          void (async () => {
            const savedToken = typeof window !== "undefined" ? window.localStorage.getItem("mb_token") : null;
            const apiKey = typeof window !== "undefined" ? window.localStorage.getItem("mb_api_key") : null;
            const primaryCred = savedToken || apiKey;
            if (primaryCred) {
              const status = await fetchCurrentUserStatus(primaryCred, true);
              if (status === "unauthorized") {
                if (apiKey && apiKey !== primaryCred) {
                  const fallbackStatus = await fetchCurrentUserStatus(apiKey, true);
                  if (fallbackStatus === "unauthorized" && active) {
                    clearSession(false);
                  }
                } else if (active) {
                  clearSession(false);
                }
              }
            } else {
              clearSession(false);
            }
            if (active) setLoading(false);
          })();
        }
      });
    };

    void initialize();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [clearSession, fetchCurrentUserStatus, syncFirebaseUserWithBackend]);

  const login = async (email: string, password: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { success: false, error: "Email and password are required." };
    }
    explicitAuthInProgressRef.current = true;
    try {
      await firebasePersistenceReady;
      const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const syncResult = await syncFirebaseUserWithBackend(credential.user, undefined, true);
      if (!syncResult.success) {
        if (syncResult.error?.toLowerCase().includes("verified email") && !credential.user.emailVerified) {
          await sendEmailVerification(credential.user).catch(() => undefined);
          return {
            success: false,
            error: "Please verify your email via the verification link sent to your inbox, then sign in again.",
          };
        }
        return {
          success: false,
          error: syncResult.error || "Check your email and password.",
        };
      }
      return {
        success: true,
        ...(syncResult.recoveredAccount !== undefined ? { recoveredAccount: syncResult.recoveredAccount } : {}),
      };
    } catch (error) {
      return {
        success: false,
        error: formatFirebaseAuthError(error, "Check your email and password."),
      };
    } finally {
      explicitAuthInProgressRef.current = false;
    }
  };

  const register = async (name: string, email: string, password: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim() || cleanEmail.split("@")[0] || "Masti Creator";
    if (!cleanEmail || !password) {
      return { success: false, error: "Name, email, and password are required." };
    }
    explicitAuthInProgressRef.current = true;
    try {
      await firebasePersistenceReady;
      const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(credential.user, { displayName: cleanName }).catch(() => undefined);
      const syncResult = await syncFirebaseUserWithBackend(credential.user, cleanName, true);
      if (!syncResult.success) {
        return {
          success: false,
          error: syncResult.error || "Firebase account created, but your MastiBase profile could not be loaded.",
        };
      }
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: formatFirebaseAuthError(error, "Could not create your Firebase account."),
      };
    } finally {
      explicitAuthInProgressRef.current = false;
    }
  };

  const sendPasswordReset = async (email: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return { success: false, error: "Enter your email address first." };
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: formatFirebaseAuthError(error, "Could not send a Firebase password reset email."),
      };
    }
  };

  const recoverDeletedFirebaseAccount = async (
    email: string,
    _newPassword: string,
    _name?: string,
  ): Promise<AuthActionResult> => sendPasswordReset(email);

  const signInWithFirebaseGoogle = async (): Promise<AuthActionResult> => {
    explicitAuthInProgressRef.current = true;
    try {
      await firebasePersistenceReady;
      const credential = await signInWithPopup(auth, googleProvider);
      const syncResult = await syncFirebaseUserWithBackend(credential.user, undefined, true);
      if (!syncResult.success) {
        return {
          success: false,
          error: syncResult.error || "Signed in with Google, but your MastiBase account could not be loaded.",
        };
      }
      return {
        success: true,
        ...(syncResult.recoveredAccount !== undefined ? { recoveredAccount: syncResult.recoveredAccount } : {}),
      };
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code || "")
        : "";
      if (code === "auth/popup-blocked" && typeof window !== "undefined" && window.self === window.top) {
        await signInWithRedirect(auth, googleProvider);
        return { success: true };
      }
      return {
        success: false,
        error: formatFirebaseAuthError(error, "Could not complete Firebase Google sign-in."),
      };
    } finally {
      explicitAuthInProgressRef.current = false;
    }
  };

  const updateSessionUser = (updatedUser: User, nextToken?: string) => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(EXPLICIT_LOGOUT_KEY);
      if (nextToken) {
        window.localStorage.setItem("mb_token", nextToken);
        setToken(nextToken);
      }
      window.localStorage.setItem("mb_user", JSON.stringify(updatedUser));
      if (updatedUser.apiKey) window.localStorage.setItem("mb_api_key", updatedUser.apiKey);
    }
    setUser(updatedUser);
  };

  const logout = () => {
    if (token) {
      void fetchWithOriginFallback('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
    if (typeof window !== "undefined") {
      window.localStorage.setItem(EXPLICIT_LOGOUT_KEY, "1");
    }
    clearSession(true);
    void signOut(auth);
  };

  const refreshUser = async () => {
    if (auth.currentUser) {
      await syncFirebaseUserWithBackend(auth.currentUser, undefined, false);
      return;
    }
    const savedCred =
      typeof window !== "undefined"
        ? window.localStorage.getItem("mb_token") || window.localStorage.getItem("mb_api_key")
        : null;
    if (savedCred) await fetchCurrentUserStatus(savedCred, true);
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