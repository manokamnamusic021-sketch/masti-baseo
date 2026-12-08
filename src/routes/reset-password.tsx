import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { confirmPasswordReset, verifyPasswordResetCode } from "firebase/auth";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/firebase";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset your MastiBase password" },
      { name: "description", content: "Set a new password for your MastiBase account." },
      { property: "og:title", content: "Reset your MastiBase password" },
      { property: "og:description", content: "Set a new password for your MastiBase account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [oobCode, setOobCode] = useState<string | null>(null);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const verifyRecoveryLink = async () => {
      const searchParams = new URLSearchParams(window.location.search);
      const code = searchParams.get("oobCode");
      if (!code) {
        if (!active) return;
        setRecoveryReady(false);
        setMessage("This password reset link is invalid or has expired. Request a new link from the sign-in window.");
        setChecking(false);
        return;
      }
      try {
        const email = await verifyPasswordResetCode(auth, code);
        if (!active) return;
        setOobCode(code);
        setAccountEmail(email);
        setRecoveryReady(true);
      } catch {
        if (!active) return;
        setRecoveryReady(false);
        setMessage("This password reset link is invalid or has expired. Request a new link from the sign-in window.");
      } finally {
        if (active) setChecking(false);
      }
    };
    void verifyRecoveryLink();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!oobCode) return;
    if (password !== confirmPassword) {
      setMessage("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await confirmPasswordReset(auth, oobCode, password);
      setRecoveryReady(false);
      setMessage("Your Firebase password has been updated. You can return to MastiBase and sign in.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10 text-slate-100">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-cyan-400">MastiBase account</p>
        <h1 className="mt-3 text-2xl font-bold">Set a new password</h1>
        {accountEmail ? (
          <p className="mt-1 text-xs text-slate-400">Resetting password for {accountEmail}</p>
        ) : null}
        {checking ? (
          <p className="mt-4 text-sm text-slate-300">Checking your reset link…</p>
        ) : recoveryReady ? (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <label className="block text-sm text-slate-300">
              New password
              <input
                type="password"
                autoComplete="new-password"
                minLength={6}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
              />
            </label>
            <label className="block text-sm text-slate-300">
              Confirm new password
              <input
                type="password"
                autoComplete="new-password"
                minLength={6}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
              />
            </label>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Saving…" : "Save new password"}
            </Button>
          </form>
        ) : null}
        {message ? <p role="status" className="mt-4 text-sm text-slate-300">{message}</p> : null}
        {!checking && !recoveryReady ? (
          <Button type="button" variant="outline" className="mt-5 w-full" onClick={() => void navigate({ to: "/" })}>
            Return to MastiBase
          </Button>
        ) : null}
      </section>
    </main>
  );
}