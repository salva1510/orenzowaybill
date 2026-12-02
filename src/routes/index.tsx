import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ComponentType } from "react";
import {
  ArrowRight,
  Loader2,
  Package,
  Printer,
  Store,
  UserRound,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuthUser, useAuthReady, signOut } from "@/lib/auth-store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Orenzo Cheese — Pack Orders or Print Products" },
      {
        name: "description",
        content:
          "Open the app and choose: pack parcel orders, or print product receipts.",
      },
      {
        property: "og:title",
        content: "Orenzo Cheese — Pack Orders or Print Products",
      },
      {
        property: "og:description",
        content:
          "Pick packing orders or receipt printing the moment you open the app.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StartScreen,
});

type Icon = ComponentType<{ className?: string }>;

function ModeCard({
  to,
  icon: IconCmp,
  title,
  sub,
  hint,
}: {
  to: "/orders" | "/pos";
  icon: Icon;
  title: string;
  sub: string;
  hint: string;
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-4 rounded-3xl border border-border bg-card p-5 shadow-card transition active:scale-[0.99] hover:border-primary/40"
    >
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <IconCmp className="h-7 w-7" />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-bold text-card-foreground">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
        <p className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-primary">
          {hint}
          <ArrowRight className="h-3.5 w-3.5" />
        </p>
      </div>
    </Link>
  );
}

function StartScreen() {
  const user = useAuthUser();
  const ready = useAuthReady();
  const navigate = useNavigate();
  const [isAdmin, setIsAdmin] = useState(true);
  const [roleChecked, setRoleChecked] = useState(false);

  // Packers only ever pack, so they go straight to their own order list.
  useEffect(() => {
    if (!user) {
      setIsAdmin(true);
      setRoleChecked(true);
      return;
    }
    let alive = true;
    setRoleChecked(false);
    void supabase
      .rpc("has_role", { _user_id: user.id, _role: "admin" })
      .then(({ data, error }) => {
        if (!alive) return;
        const admin = error ? true : Boolean(data);
        setIsAdmin(admin);
        setRoleChecked(true);
        if (!admin) void navigate({ to: "/orders", replace: true });
      });
    return () => {
      alive = false;
    };
  }, [user, navigate]);

  if (!ready || (user && !roleChecked)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="bg-brand-gradient px-5 pt-8 pb-7 text-primary-foreground">
        <div className="mx-auto flex max-w-md items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary-foreground/20">
            <Store className="h-6 w-6" />
          </div>
          <div className="flex-1">
            <h1 className="text-xl font-bold">Orenzo Cheese</h1>
            <p className="text-xs opacity-80">What do you want to do?</p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-4 pt-5">
        <div className="space-y-4">
          <ModeCard
            to="/orders"
            icon={Package}
            title="Pack orders"
            sub="See the parcels assigned to you and mark them packed."
            hint="Go to packing"
          />
          <ModeCard
            to="/pos"
            icon={Printer}
            title="Print products"
            sub="Ring up products and print the waybill receipt."
            hint="Go to printing"
          />
        </div>
      </main>

      <footer className="mx-auto w-full max-w-md px-4 pt-4 pb-6">
        {user ? (
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">
              Signed in as{" "}
              <span className="font-semibold text-foreground">
                {user.email ?? "your account"}
              </span>
              {isAdmin ? " — admin" : ""}
            </p>
            <button
              type="button"
              onClick={() => void signOut()}
              className="mt-3 w-full rounded-2xl bg-secondary py-3 text-sm font-bold text-secondary-foreground"
            >
              Sign out
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">
              Sign in to keep your products and print history on any device.
            </p>
            <Link
              to="/auth"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3 text-sm font-bold text-primary-foreground"
            >
              <UserRound className="h-4 w-4" />
              Sign in / Create account
            </Link>
          </div>
        )}
      </footer>
    </div>
  );
}
