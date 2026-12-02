import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Store, Loader2, Lock } from "lucide-react";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Set new password — Orenzo Cheese POS" },
      { name: "description", content: "Set a new password for your Orenzo Cheese POS account." },
      { property: "og:title", content: "Set new password — Orenzo Cheese POS" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [isRecovery, setIsRecovery] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsRecovery(window.location.hash.includes("type=recovery"));
  }, []);

  const submit = async () => {
    setError(null);
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setDone(true);
      setTimeout(() => void navigate({ to: "/" }), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-gradient text-primary-foreground">
            <Store className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-lg font-bold text-foreground">Set a new password</h1>
        </div>

        {done ? (
          <p className="rounded-xl bg-secondary px-3 py-3 text-center text-sm text-secondary-foreground">
            Password updated. Taking you to the app…
          </p>
        ) : !isRecovery ? (
          <div className="space-y-4 text-center">
            <p className="rounded-xl bg-secondary px-3 py-3 text-sm text-secondary-foreground">
              This link is invalid or has expired. Request a new reset link.
            </p>
            <Link
              to="/forgot-password"
              className="block rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground"
            >
              Request new link
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {error && (
              <p className="rounded-xl bg-destructive/10 px-3 py-2.5 text-center text-xs text-destructive">
                {error}
              </p>
            )}
            <label className="block text-xs font-semibold text-muted-foreground">
              New password
              <span className="relative mt-1.5 block">
                <Lock className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-lg border border-border bg-card py-2.5 pr-3 pl-8 text-sm outline-none placeholder:text-muted-foreground"
                />
              </span>
            </label>
            <label className="block text-xs font-semibold text-muted-foreground">
              Confirm new password
              <span className="relative mt-1.5 block">
                <Lock className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repeat new password"
                  className="w-full rounded-lg border border-border bg-card py-2.5 pr-3 pl-8 text-sm outline-none placeholder:text-muted-foreground"
                />
              </span>
            </label>
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Update password
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
