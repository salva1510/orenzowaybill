import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Folder,
  FolderOpen,
  Loader2,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuthUser, signOut } from "@/lib/auth-store";

export const Route = createFileRoute("/orders")({
  head: () => ({
    meta: [
      { title: "Packing Orders — Orenzo Cheese" },
      {
        name: "description",
        content: "Admins send parcel orders to packers; packers see what to wrap and mark them packed.",
      },
      { property: "og:title", content: "Packing Orders — Orenzo Cheese" },
      {
        property: "og:description",
        content: "Assign Shopee, Lazada and TikTok parcels to packers and track what is packed.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrdersPage,
});

type OrderItem = {
  name: string;
  qty: number;
  image?: string | undefined;
  emoji?: string | undefined;
};
type Order = {
  id: string;
  order_no: number;
  waybill_order_id: string;
  assigned_to: string;
  customer_name: string;
  mop: string;
  items: OrderItem[];
  note: string;
  status: string;
  packed_at: string | null;
  created_at: string;
};
type Member = { id: string; name: string; isAdmin: boolean };

const MOPS = ["TikTok", "Shopee", "Lazada", "Instant"];

const FOLDERS = ["Shopee", "TikTok", "Lazada", "Instant"];

function folderOf(o: Order): string {
  const m = o.mop.trim().toLowerCase();
  return FOLDERS.find((f) => f.toLowerCase() === m) ?? "Other";
}

function FolderTabs({
  orders,
  value,
  onChange,
}: {
  orders: Order[];
  value: string;
  onChange: (v: string) => void;
}) {
  const counts = new Map<string, number>();
  for (const o of orders) {
    const f = folderOf(o);
    counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  const tabs: string[] = ["", ...FOLDERS, ...(counts.get("Other") ? ["Other"] : [])];
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {tabs.map((t) => {
        const n = t === "" ? orders.length : (counts.get(t) ?? 0);
        const on = value === t;
        return (
          <button
            key={t || "all"}
            type="button"
            onClick={() => onChange(t)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
              on ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground"
            }`}
          >
            {on ? <FolderOpen className="h-3.5 w-3.5" /> : <Folder className="h-3.5 w-3.5" />}
            {t || "All"} ({n})
          </button>
        );
      })}
    </div>
  );
}

function toItems(raw: unknown): OrderItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const qty = Math.max(1, Math.floor(Number(o["qty"]) || 1));
    const image = typeof o["image"] === "string" && o["image"] ? o["image"] : undefined;
    const emoji = typeof o["emoji"] === "string" && o["emoji"] ? o["emoji"] : undefined;
    return { name: String(o["name"] ?? ""), qty, image, emoji };
  });
}

function matchesSearch(o: Order, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return (
    o.customer_name.toLowerCase().includes(s) ||
    o.waybill_order_id.toLowerCase().includes(s) ||
    String(o.order_no).includes(s) ||
    o.mop.toLowerCase().includes(s) ||
    o.items.some((it) => it.name.toLowerCase().includes(s))
  );
}

const timeLabel = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const dayKey = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

function OrdersPage() {
  const user = useAuthUser();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user) return;
    void supabase
      .rpc("has_role", { _user_id: user.id, _role: "admin" })
      .then(({ data }) => setIsAdmin(Boolean(data)));
  }, [user]);

  return (
    <div className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-20 bg-brand-gradient px-4 pt-5 pb-4 text-primary-foreground">
        <div className="flex items-center gap-3">
          {isAdmin !== false && (
            <Link
              to="/pos"
              aria-label="Back to POS"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-foreground/20"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
          )}
          <div className="flex-1">
            <p className="text-xs opacity-80">{isAdmin ? "Admin" : "Packer"}</p>
            <h1 className="text-lg font-bold">Packing Orders</h1>
          </div>
          {isAdmin === false ? (
            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded-xl bg-primary-foreground/20 px-3 py-2 text-xs font-bold"
            >
              Sign out
            </button>
          ) : (
            <Package className="h-6 w-6 opacity-80" />
          )}
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pt-4">
        {!user ? (
          <div className="rounded-2xl border border-border bg-card p-5 text-center text-sm">
            <p className="text-muted-foreground">Sign in to see your packing orders.</p>
            <Link
              to="/auth"
              className="mt-3 inline-flex rounded-2xl bg-primary px-5 py-3 font-bold text-primary-foreground"
            >
              Sign in
            </Link>
          </div>
        ) : isAdmin === null ? (
          <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" />
        ) : isAdmin ? (
          <AdminView userId={user.id} />
        ) : (
          <PackerView userId={user.id} />
        )}
      </main>
    </div>
  );
}

function ItemThumb({ item, size }: { item: OrderItem; size: string }) {
  if (item.image) {
    return (
      <img
        src={item.image}
        alt={item.name}
        className={`${size} shrink-0 rounded-lg border border-border object-cover`}
      />
    );
  }
  return (
    <span
      className={`${size} flex shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-lg`}
    >
      {item.emoji || "📦"}
    </span>
  );
}

function OrderCard({
  order,
  packerName,
  onToggle,
  onDelete,
  onEdit,
  active,
  onSelect,
}: {
  order: Order;
  packerName?: string | undefined;
  onToggle?: () => void;
  onDelete?: () => void;
  onEdit?: () => void;
  active?: boolean;
  onSelect?: () => void;
}) {
  const packed = order.status === "packed";
  const total = order.items.reduce((s, i) => s + i.qty, 0);
  return (
    <div
      onClick={
        onSelect
          ? (e) => {
              if (!(e.target as HTMLElement).closest("button")) onSelect();
            }
          : undefined
      }
      className={`rounded-2xl border p-3 transition-all sm:p-4 ${
        packed
          ? "border-border bg-secondary/50 opacity-75"
          : active
            ? "border-primary bg-card shadow-lg ring-2 ring-primary/40"
            : "border-primary/40 bg-card"
      } ${onSelect ? "cursor-pointer" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-bold">{order.customer_name || "—"}</p>
          <p className="text-xs font-bold tabular-nums text-primary">
            Order ID# {order.waybill_order_id || String(order.order_no).padStart(4, "0")}
          </p>
          <p className="text-xs leading-snug text-muted-foreground">
            {order.mop || "—"} · {timeLabel(order.created_at)}
            {packerName ? ` · ${packerName}` : ""}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
            packed
              ? "bg-primary text-primary-foreground"
              : active
                ? "bg-primary text-primary-foreground"
                : "bg-accent text-accent-foreground"
          }`}
        >
          {packed ? "Packed" : active ? "Pinapack mo ngayon" : "To pack"}
        </span>
      </div>
      <ul className="mt-3 divide-y divide-border border-y border-border text-sm">
        {order.items.map((it, i) => (
          <li key={i} className="flex min-w-0 items-center justify-between gap-2 py-1.5">
            <span className="flex min-w-0 items-center gap-2">
              <ItemThumb item={it} size="h-8 w-8" />
              <span className="truncate">{it.name}</span>
            </span>
            <span className="shrink-0 font-bold tabular-nums">×{it.qty}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-right text-xs text-muted-foreground">{total} pcs total</p>
      {order.note && <p className="mt-2 rounded-lg bg-secondary px-3 py-2 text-xs">{order.note}</p>}
      <div className="mt-3 flex gap-2">
        {onToggle && (
          <button
            onClick={onToggle}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold ${packed ? "bg-secondary text-secondary-foreground" : "bg-primary text-primary-foreground"}`}
          >
            {packed ? <Undo2 className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            {packed ? "Undo packed" : "Mark packed"}
          </button>
        )}
        {onEdit && !packed && (
          <button
            onClick={onEdit}
            aria-label="Edit order"
            className="rounded-xl bg-secondary px-3 text-secondary-foreground"
          >
            <Pencil className="h-4 w-4" />
          </button>
        )}
        {onDelete && (
          <button
            onClick={onDelete}
            aria-label="Delete order"
            className="rounded-xl bg-destructive/10 px-3 text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function useOrders(filter: { assignedTo?: string }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    let q = supabase
      .from("packing_orders")
      .select(
        "id, order_no, waybill_order_id, assigned_to, customer_name, mop, items, note, status, packed_at, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(300);
    if (filter.assignedTo) q = q.eq("assigned_to", filter.assignedTo);
    const { data } = await q;
    setOrders((data ?? []).map((o) => ({ ...o, items: toItems(o.items) })));
    setLoading(false);
  }, [filter.assignedTo]);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 20000);
    return () => clearInterval(t);
  }, [load]);
  return { orders, loading, reload: load };
}

async function togglePacked(order: Order) {
  const { error } = await supabase.rpc("set_order_packed", {
    _order_id: order.id,
    _packed: order.status !== "packed",
  });
  if (error) alert(error.message);
}

function PackerOrderModal({
  order,
  onClose,
  onToggle,
}: {
  order: Order;
  onClose: () => void;
  onToggle: () => void;
}) {
  const packed = order.status === "packed";
  const total = order.items.reduce((s, i) => s + i.qty, 0);
  const [zoom, setZoom] = useState<number | null>(null);
  const zoomItem = zoom === null ? undefined : order.items[zoom];
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-background p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-2xl font-black leading-tight">{order.customer_name || "—"}</p>
            <p className="text-sm font-bold tabular-nums text-primary">
              Order ID# {order.waybill_order_id || String(order.order_no).padStart(4, "0")}
            </p>
            <p className="text-sm text-muted-foreground">
              {order.mop || "—"} · {timeLabel(order.created_at)}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-full bg-secondary p-2 text-secondary-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-4 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          Tap a picture to see it bigger
        </p>
        <div
          className={`mt-2 grid gap-3 ${
            order.items.length <= 2 ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-3"
          }`}
        >
          {order.items.map((it, i) => (
            <button
              key={i}
              onClick={() => setZoom(i)}
              className="rounded-2xl border border-border bg-card p-2 text-left"
            >
              <div
                className={`w-full overflow-hidden rounded-xl border border-border bg-secondary ${
                  order.items.length <= 2 ? "aspect-[4/3] max-h-[46vh]" : "aspect-square"
                }`}
              >
                {it.image ? (
                  <img src={it.image} alt={it.name} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-6xl">
                    {it.emoji || "📦"}
                  </span>
                )}
              </div>
              <p className="mt-2 text-base font-black leading-snug">{it.name}</p>
              <span className="mt-1 inline-block rounded-lg bg-primary px-3 py-0.5 text-lg font-black tabular-nums text-primary-foreground">
                ×{it.qty}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-right text-sm font-bold text-muted-foreground">{total} pcs total</p>
        {order.note && (
          <p className="mt-3 rounded-xl bg-secondary px-3 py-2 text-sm font-semibold">{order.note}</p>
        )}
        <button
          onClick={onToggle}
          className={`mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-base font-black ${
            packed ? "bg-secondary text-secondary-foreground" : "bg-primary text-primary-foreground"
          }`}
        >
          {packed ? <Undo2 className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
          {packed ? "Undo packed" : "Mark packed"}
        </button>
      </div>
      {zoomItem && (
        <div
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-background p-5"
          onClick={(e) => {
            e.stopPropagation();
            setZoom(null);
          }}
        >
          {zoomItem.image ? (
            <img
              src={zoomItem.image}
              alt={zoomItem.name}
              className="max-h-[68vh] w-full max-w-lg rounded-3xl border border-border object-contain"
            />
          ) : (
            <span className="flex aspect-square w-full max-w-lg items-center justify-center rounded-3xl border border-border bg-secondary text-8xl">
              {zoomItem.emoji || "📦"}
            </span>
          )}
          <p className="text-center text-2xl font-black leading-tight">{zoomItem.name}</p>
          <span className="rounded-xl bg-primary px-4 py-1 text-2xl font-black tabular-nums text-primary-foreground">
            ×{zoomItem.qty}
          </span>
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Tap anywhere to go back
          </p>
        </div>
      )}
    </div>
  );
}

function PackerView({ userId }: { userId: string }) {
  const { orders, loading, reload } = useOrders({ assignedTo: userId });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [folder, setFolder] = useState("");
  const inFolder = (o: Order) => !folder || folderOf(o) === folder;
  const pendingAll = orders.filter((o) => o.status !== "packed" && matchesSearch(o, q));
  const pending = pendingAll.filter(inFolder);
  const packed = orders.filter((o) => o.status === "packed" && matchesSearch(o, q)).filter(inFolder);
  const selected = orders.find((o) => o.id === selectedId) ?? null;
  if (loading) return <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" />;
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, Order ID, MOP, product…"
          className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-8 text-sm outline-none"
        />
        {q && (
          <button
            onClick={() => setQ("")}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <FolderTabs orders={pendingAll} value={folder} onChange={setFolder} />
      <p className="text-sm font-bold">To pack ({pending.length})</p>
      {pending.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Tap an order to see the product pictures big. Tap a picture to zoom in.
        </p>
      )}
      {pending.length === 0 && (
        <p className="rounded-2xl bg-secondary p-4 text-center text-sm text-muted-foreground">
          No orders to pack right now.
        </p>
      )}
      {pending.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {pending.map((o) => (
            <OrderCard
              key={o.id}
              order={o}
              onSelect={() => setSelectedId(o.id)}
              onToggle={() => togglePacked(o).then(reload)}
            />
          ))}
        </div>
      )}
      {packed.length > 0 && <p className="pt-3 text-sm font-bold">Packed ({packed.length})</p>}
      {packed.map((o) => (
        <OrderCard key={o.id} order={o} onToggle={() => togglePacked(o).then(reload)} />
      ))}
      {selected && (
        <PackerOrderModal
          order={selected}
          onClose={() => setSelectedId(null)}
          onToggle={() =>
            togglePacked(selected).then(() => {
              setSelectedId(null);
              void reload();
            })
          }
        />
      )}
    </div>
  );
}

function AdminView({ userId }: { userId: string }) {
  const [tab, setTab] = useState<"orders" | "records" | "team">("orders");
  const [members, setMembers] = useState<Member[]>([]);
  const loadMembers = useCallback(async () => {
    const [{ data: profiles }, { data: roles }] = await Promise.all([
      supabase.from("profiles").select("id, name").order("created_at"),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    const admins = new Set((roles ?? []).filter((r) => r.role === "admin").map((r) => r.user_id));
    setMembers(
      (profiles ?? []).map((p) => ({ id: p.id, name: p.name || "No name", isAdmin: admins.has(p.id) })),
    );
  }, []);
  useEffect(() => void loadMembers(), [loadMembers]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1">
        {(["orders", "records", "team"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-bold ${tab === t ? "bg-primary text-primary-foreground" : "text-secondary-foreground"}`}
          >
            {t === "orders" ? (
              <Package className="h-4 w-4" />
            ) : t === "records" ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <Users className="h-4 w-4" />
            )}
            {t === "orders" ? "Orders" : t === "records" ? "Records" : "Team"}
          </button>
        ))}
      </div>
      {tab === "orders" ? (
        <AdminOrders userId={userId} members={members} />
      ) : tab === "records" ? (
        <RecordsView members={members} />
      ) : (
        <TeamList userId={userId} members={members} reload={loadMembers} />
      )}
    </div>
  );
}

function AdminOrders({ userId, members }: { userId: string; members: Member[] }) {
  const { orders, loading, reload } = useOrders({});
  const [productCatalog, setProductCatalog] = useState<
    { name: string; image: string | null; emoji: string }[]
  >([]);
  const [assignedTo, setAssignedTo] = useState("");
  const [customer, setCustomer] = useState("");
  const [orderId, setOrderId] = useState("");
  const [mop, setMop] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState<OrderItem[]>([{ name: "", qty: 1 }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState<"pending" | "packed">("pending");
  const [q, setQ] = useState("");
  const [folder, setFolder] = useState("");
  const [editing, setEditing] = useState<Order | null>(null);

  useEffect(() => {
    void supabase
      .from("products")
      .select("name, image, emoji")
      .order("name")
      .then(({ data }) =>
        setProductCatalog(
          (data ?? []).map((p) => ({
            name: p.name,
            image: p.image,
            emoji: p.emoji || "📦",
          })),
        ),
      );
  }, []);

  const productByName = useMemo(() => {
    const m = new Map<string, { image: string | null; emoji: string }>();
    for (const p of productCatalog) m.set(p.name.trim().toLowerCase(), p);
    return m;
  }, [productCatalog]);

  const names = useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members]);

  const setItem = (i: number, patch: Partial<OrderItem>) =>
    setItems((list) => list.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

  const setItemName = (i: number, name: string) => {
    const match = productByName.get(name.trim().toLowerCase());
    setItem(i, {
      name,
      image: match?.image ?? undefined,
      emoji: match?.emoji ?? undefined,
    });
  };

  const resetForm = () => {
    setEditing(null);
    setCustomer("");
    setOrderId("");
    setNote("");
    setMop("");
    setItems([{ name: "", qty: 1 }]);
  };

  const startEdit = (o: Order) => {
    setEditing(o);
    setAssignedTo(o.assigned_to);
    setCustomer(o.customer_name);
    setOrderId(o.waybill_order_id);
    setMop(o.mop);
    setNote(o.note);
    setItems(o.items.length > 0 ? o.items.map((it) => ({ ...it })) : [{ name: "", qty: 1 }]);
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const save = async () => {
    setError(null);
    const clean = items
      .map((it) => {
        const name = it.name.trim();
        const match = productByName.get(name.toLowerCase());
        return {
          name,
          qty: Math.max(1, Math.floor(it.qty) || 1),
          image: it.image ?? match?.image ?? undefined,
          emoji: it.emoji ?? match?.emoji ?? undefined,
        };
      })
      .filter((it) => it.name);
    if (!assignedTo) return setError("Pumili ng packer.");
    if (clean.length === 0) return setError("Add at least one product.");
    setSaving(true);
    const payload = {
      assigned_to: assignedTo,
      customer_name: customer.trim(),
      waybill_order_id: orderId.trim(),
      mop: mop.trim(),
      note: note.trim(),
      items: clean,
    };
    const { error: err } = editing
      ? await supabase.from("packing_orders").update(payload).eq("id", editing.id)
      : await supabase.from("packing_orders").insert({ ...payload, created_by: userId });
    setSaving(false);
    if (err) return setError(err.message);
    resetForm();
    void reload();
  };

  const remove = async (o: Order) => {
    if (!confirm("Delete this order?")) return;
    await supabase.from("packing_orders").delete().eq("id", o.id);
    void reload();
  };

  const input =
    "mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none";
  const byStatus = orders.filter(
    (o) => (show === "packed") === (o.status === "packed") && matchesSearch(o, q),
  );
  const visible = folder ? byStatus.filter((o) => folderOf(o) === folder) : byStatus;

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <p className="font-bold">{editing ? "Edit packing order" : "New packing order"}</p>
          {editing && (
            <button
              onClick={resetForm}
              className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-secondary-foreground"
            >
              Cancel edit
            </button>
          )}
        </div>
        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
        <label className="block text-xs font-semibold text-muted-foreground">
          Packer
          <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className={input}>
            <option value="">Select packer…</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.isAdmin ? " (admin)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold text-muted-foreground">
          Name
          <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Buyer name" className={input} />
        </label>
        <label className="block text-xs font-semibold text-muted-foreground">
          Order ID
          <input value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder="Order ID from waybill" className={input} />
        </label>
        <div className="text-xs font-semibold text-muted-foreground">
          MOP
          <input value={mop} onChange={(e) => setMop(e.target.value)} placeholder="TikTok, Shopee, Lazada" className={input} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {MOPS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMop(m)}
                className={`rounded-full px-3 py-1 text-xs font-bold ${mop === m ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground">Products</p>
          <datalist id="order-products">
            {productCatalog.map((p) => (
              <option key={p.name} value={p.name} />
            ))}
          </datalist>
          {items.map((it, i) => (
            <div key={i} className="flex items-center gap-2">
              <ItemThumb item={it} size="h-9 w-9" />
              <input
                list="order-products"
                value={it.name}
                onChange={(e) => setItemName(i, e.target.value)}
                placeholder="Product"
                className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
              />
              <button onClick={() => setItem(i, { qty: Math.max(1, it.qty - 1) })} className="rounded-lg bg-secondary p-2" aria-label="Less">
                <Minus className="h-3.5 w-3.5" />
              </button>
              <input
                inputMode="numeric"
                value={it.qty}
                onChange={(e) => setItem(i, { qty: Math.max(1, parseInt(e.target.value.replace(/\D/g, "")) || 1) })}
                className="w-12 rounded-lg border border-border bg-background py-2 text-center text-sm tabular-nums outline-none"
              />
              <button onClick={() => setItem(i, { qty: it.qty + 1 })} className="rounded-lg bg-secondary p-2" aria-label="More">
                <Plus className="h-3.5 w-3.5" />
              </button>
              {items.length > 1 && (
                <button onClick={() => setItems((l) => l.filter((_, idx) => idx !== i))} className="p-1 text-destructive" aria-label="Remove product">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          <button
            onClick={() => setItems((l) => [...l, { name: "", qty: 1 }])}
            className="flex items-center gap-1 text-xs font-bold text-primary"
          >
            <Plus className="h-3.5 w-3.5" /> Add product
          </button>
        </div>
        <label className="block text-xs font-semibold text-muted-foreground">
          Note (optional)
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. fragile, double wrap" className={input} />
        </label>
        <button
          onClick={save}
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {editing ? "Save changes" : "Send to packer"}
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, Order ID, MOP, product…"
          className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-8 text-sm outline-none"
        />
        {q && (
          <button
            onClick={() => setQ("")}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <FolderTabs orders={byStatus} value={folder} onChange={setFolder} />
      <div className="flex gap-2">
        {(["pending", "packed"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setShow(s)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${show === s ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground"}`}
          >
            {s === "pending" ? "To pack" : "Packed"} ({orders.filter((o) => (s === "packed") === (o.status === "packed")).length})
          </button>
        ))}
      </div>
      {loading ? (
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
      ) : visible.length === 0 ? (
        <p className="rounded-2xl bg-secondary p-4 text-center text-sm text-muted-foreground">No orders here.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          {visible.map((o) => (
            <OrderCard
              key={o.id}
              order={o}
              packerName={names.get(o.assigned_to)}
              onDelete={() => remove(o)}
              onEdit={() => startEdit(o)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function RecordsView({ members }: { members: Member[] }) {
  const { orders, loading } = useOrders({});
  const names = useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members]);

  const days = useMemo(() => {
    const packed = orders.filter((o) => o.status === "packed" && o.packed_at);
    const byDay = new Map<
      string,
      { items: Map<string, number>; packers: Map<string, number>; orders: number; instant: number }
    >();
    for (const o of packed) {
      const key = dayKey(o.packed_at!);
      let day = byDay.get(key);
      if (!day) {
        day = { items: new Map(), packers: new Map(), orders: 0, instant: 0 };
        byDay.set(key, day);
      }
      day.orders += 1;
      if (o.mop.trim().toLowerCase() === "instant") day.instant += 1;
      day.packers.set(o.assigned_to, (day.packers.get(o.assigned_to) ?? 0) + 1);
      for (const it of o.items) {
        day.items.set(it.name, (day.items.get(it.name) ?? 0) + it.qty);
      }
    }
    return [...byDay.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([date, d]) => ({
        date,
        orders: d.orders,
        instant: d.instant,
        packers: [...d.packers.entries()]
          .map(([id, count]) => ({ name: names.get(id) ?? "Unknown", count }))
          .sort((a, b) => b.count - a.count),
        items: [...d.items.entries()]
          .map(([name, qty]) => ({ name, qty }))
          .sort((a, b) => b.qty - a.qty),
        totalQty: [...d.items.values()].reduce((s, n) => s + n, 0),
      }));
  }, [orders, names]);

  if (loading)
    return <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" />;
  if (days.length === 0)
    return (
      <p className="rounded-2xl bg-secondary p-4 text-center text-sm text-muted-foreground">
        No packed orders yet.
      </p>
    );
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Every packed item and the per-packer counts, grouped by day (Manila time).
      </p>
      {days.map((d) => (
        <div key={d.date} className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center justify-between gap-2 bg-foreground px-4 py-2.5 text-background">
            <p className="text-sm font-bold tabular-nums">{d.date}</p>
            <p className="text-xs font-bold">
              {d.orders} packed · {d.totalQty} pcs
              {d.instant > 0 && ` · ⚡ ${d.instant} instant`}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 px-4 pt-3">
            {d.packers.map((p) => (
              <span
                key={p.name}
                className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-secondary-foreground"
              >
                {p.name}: {p.count} packed
              </span>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 p-4 sm:grid-cols-5">
            {d.items.map((it) => (
              <div key={it.name} className="rounded-xl bg-secondary p-2.5 text-center">
                <p className="truncate text-xs font-semibold text-secondary-foreground">{it.name}</p>
                <p className="mt-1 text-xl font-black tabular-nums">{it.qty}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function TeamList({ userId, members, reload }: { userId: string; members: Member[]; reload: () => Promise<void> }) {
  const toggleAdmin = async (m: Member) => {
    if (m.isAdmin) {
      if (!confirm(`Make ${m.name} a user (packer)?`)) return;
      await supabase.from("user_roles").delete().eq("user_id", m.id).eq("role", "admin");
    } else {
      if (!confirm(`Gawing admin si ${m.name}?`)) return;
      await supabase.from("user_roles").insert({ user_id: m.id, role: "admin" });
    }
    void reload();
  };
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Every new account is a user (packer). Make the people who create orders admin here.
      </p>
      {members.map((m) => (
        <div key={m.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{m.name}</p>
            <p className="text-xs text-muted-foreground">{m.isAdmin ? "Admin" : "User"}</p>
          </div>
          {m.id === userId ? (
            <span className="text-xs text-muted-foreground">You</span>
          ) : (
            <button
              onClick={() => toggleAdmin(m)}
              className="flex items-center gap-1 rounded-xl bg-secondary px-3 py-2 text-xs font-bold text-secondary-foreground"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {m.isAdmin ? "Make user" : "Make admin"}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
