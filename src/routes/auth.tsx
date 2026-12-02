import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Store, Loader2, Mail, Lock, UserRound } from "lucide-react";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Orenzo Cheese POS" },
      {
        name: "description",
        content: "Sign in to sync your Orenzo Cheese products and print history across devices.",
      },
      { property: "og:title", content: "Sign in — Orenzo Cheese POS" },
      {
        property: "og:description",
        content: "Sign in to sync your products and print history across devices.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 5.04c1.7 0 3.22.59 4.42 1.73l3.29-3.29C17.73 1.64 15.09.5 12 .5 7.46.5 3.55 3.12 1.7 6.94l3.84 2.98C6.44 7.14 8.98 5.04 12 5.04z"
      />
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.67-.22-2.46H12v4.65h6.45c-.28 1.5-1.13 2.77-2.4 3.62l3.72 2.88c2.17-2 3.73-4.96 3.73-8.69z"
      />
      <path
        fill="#FBBC05"
        d="M5.55 14.08a6.98 6.98 0 0 1 0-4.16L1.7 6.94a11.5 11.5 0 0 0 0 10.12l3.85-2.98z"
      />
      <path
        fill="#34A853"
        d="M12 23.5c3.09 0 5.68-1.02 7.57-2.77l-3.72-2.88c-1.03.7-2.35 1.11-3.85 1.11-3.02 0-5.56-2.1-6.46-4.88l-3.84 2.98C3.55 20.88 7.46 23.5 12 23.5z"
      />
    </svg>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<null | "email" | "google">(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) void navigate({ to: "/" });
    });
  }, [navigate]);

  const submit = async () => {
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy("email");
    try {
      if (mode === "signup") {
        if (!name.trim()) {
          setError("Enter your name.");
          return;
        }
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { name: name.trim() },
          },
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setNotice("Check your email to confirm your account, then sign in.");
        } else {
          void navigate({ to: "/" });
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        void navigate({ to: "/" });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const signInWithGoogle = async () => {
    setError(null);
    setBusy("google");
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin,
      });
      if (result.error) setError(result.error.message);
      if (!result.redirected) setBusy(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
      setBusy(null);
    }
  };

  const inputClass =
    "mt-1.5 w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-gradient text-primary-foreground">
            <Store className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-lg font-bold text-foreground">Orenzo Cheese</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in to keep your products and print history on every device.
          </p>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1">
          {(["signin", "signup"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setError(null);
                setNotice(null);
              }}
              className={`rounded-lg py-2 text-sm font-bold transition-colors ${
                mode === m ? "bg-primary text-primary-foreground" : "text-secondary-foreground"
              }`}
            >
              {m === "signin" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>

        {notice && (
          <p className="mb-3 rounded-xl bg-secondary px-3 py-2.5 text-center text-xs text-secondary-foreground">
            {notice}
          </p>
        )}
        {error && (
          <p className="mb-3 rounded-xl bg-destructive/10 px-3 py-2.5 text-center text-xs text-destructive">
            {error}
          </p>
        )}

        <div className="space-y-3">
          {mode === "signup" && (
            <label className="block text-xs font-semibold text-muted-foreground">
              Name
              <span className="relative block">
                <UserRound className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className={`${inputClass} pl-8`}
                />
              </span>
            </label>
          )}
          <label className="block text-xs font-semibold text-muted-foreground">
            Email
            <span className="relative block">
              <Mail className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                inputMode="email"
                autoCapitalize="none"
                placeholder="you@example.com"
                className={`${inputClass} pl-8`}
              />
            </span>
          </label>
          <label className="block text-xs font-semibold text-muted-foreground">
            Password
            <span className="relative block">
              <Lock className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
                className={`${inputClass} pl-8`}
              />
            </span>
          </label>

          <button
            type="button"
            onClick={submit}
            disabled={busy !== null}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {busy === "email" && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "signin" ? "Sign in" : "Create account"}
          </button>

          {mode === "signin" && (
            <button
              type="button"
              onClick={() => navigate({ to: "/forgot-password" })}
              className="w-full text-center text-xs font-semibold text-muted-foreground underline"
            >
              Forgot password?
            </button>
          )}

          <div className="flex items-center gap-3 py-1">
            <span className="h-px flex-1 bg-border" />
            <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
              or
            </span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={busy !== null}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card py-3.5 text-sm font-bold text-foreground disabled:opacity-50"
          >
            {busy === "google" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <GoogleIcon />
            )}
            Continue with Google
          </button>
        </div>
      </div>
    </div>
  );
}
