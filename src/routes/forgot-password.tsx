import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Store, Loader2, Mail } from "lucide-react";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: "Reset password — Orenzo Cheese POS" },
      { name: "description", content: "Request a password reset link for your Orenzo Cheese POS account." },
      { property: "og:title", content: "Reset password — Orenzo Cheese POS" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!email.trim()) {
      setError("Enter your email.");
      return;
    }
    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetError) throw resetError;
      setSent(true);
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
          <h1 className="mt-3 text-lg font-bold text-foreground">Forgot password?</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            We'll email you a link to set a new password.
          </p>
        </div>

        {sent ? (
          <div className="space-y-4 text-center">
            <p className="rounded-xl bg-secondary px-3 py-3 text-sm text-secondary-foreground">
              Check your email — we sent a reset link to {email.trim()}.
            </p>
            <Link
              to="/auth"
              className="block rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground"
            >
              Back to sign in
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
              Email
              <span className="relative mt-1.5 block">
                <Mail className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  inputMode="email"
                  autoCapitalize="none"
                  placeholder="you@example.com"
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
              Send reset link
            </button>
            <Link
              to="/auth"
              className="block text-center text-xs font-semibold text-muted-foreground underline"
            >
              Back to sign in
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
