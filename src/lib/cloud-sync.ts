import { supabase } from "@/integrations/supabase/client";

export type Product = {
  id: string;
  name: string;
  price: number;
  category: string;
  emoji: string;
  stock: number;
  favorite?: boolean;
  image?: string | undefined;
  platformPrices?: {
    tiktok?: number;
    shopee?: number;
    lazada?: number;
    instant?: number;
  };
  nameBold?: boolean;
  nameSize?: string;
  nameHighlight?: string;
  priceBold?: boolean;
  priceSize?: string;
  priceHighlight?: string;
};

export type HistoryItem = { id: string; name: string; price: number; qty: number };

export type HistoryEntry = {
  id: string;
  printedAt: string; // ISO timestamp when the record was created/printed
  /** Manila calendar date the sale belongs to; absent on legacy records. */
  saleDate?: string;
  /** Manual sales are retained beyond the print-history window. */
  manualSale?: boolean;
  /** Device-local staff name captured when the print/sale was prepared. */
  preparedBy?: string;
  customerName: string;
  mop: string;
  items: HistoryItem[];
  /** Discount actually applied to this sale. Absent on legacy records. */
  discount?: number;
  /** Net sales total after the applied discount. Absent on legacy records. */
  total?: number;
  /** True only when the receipt's discount/total values were explicitly saved. */
  salesTotalsRecorded?: boolean;
};

function grossHistoryTotal(items: HistoryItem[]): number {
  return items.reduce(
    (sum, item) => sum + Math.max(0, Number(item.price) || 0) * itemQtyForSales(item.qty),
    0,
  );
}

function itemQtyForSales(qty: number): number {
  const value = Number(qty);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function serializeHistoryItems(entry: HistoryEntry) {
  const gross = grossHistoryTotal(entry.items);
  const discount = Math.max(0, Number(entry.discount) || 0);
  const total = Number.isFinite(Number(entry.total))
    ? Math.max(0, Number(entry.total))
    : Math.max(0, gross - discount);

  // Keep items as an array for compatibility with older app versions.
  // Older clients read each line's normal fields and safely ignore __sales.
  return entry.items.map((item, index) =>
    index === 0
      ? {
          ...item,
          __sales: {
            // Legacy receipts keep version 1: their discount was never recorded.
            version: entry.saleDate || entry.manualSale ? 3 : entry.salesTotalsRecorded === true ? 2 : 1,
            discount,
            total,
            saleDate: entry.saleDate ?? null,
            manualSale: entry.manualSale === true,
            preparedBy: entry.preparedBy ?? null,
          },
        }
      : item,
  );
}

/** Print history is kept for this many Manila calendar days, newest first. */
export const HISTORY_RETENTION_DAYS = 7;

/**
 * Instant where the kept window begins: the last 14 Manila calendar days,
 * today included. Manila is UTC+8 all year, so its day starts 8h before
 * that day's UTC midnight.
 */
export function historyCutoffMs(now: Date = new Date()): number {
  const manila = new Date(now.getTime() + 8 * 3_600_000);
  const startUtc = Date.UTC(
    manila.getUTCFullYear(),
    manila.getUTCMonth(),
    manila.getUTCDate() - (HISTORY_RETENTION_DAYS - 1),
  );
  return startUtc - 8 * 3_600_000;
}

/** Drop print records older than the retention window. */
export function pruneHistory<T extends { printedAt: string }>(entries: T[]): T[] {
  const cutoff = historyCutoffMs();
  return entries.filter((e) => {
    if ((e as T & { manualSale?: boolean }).manualSale === true) return true;
    const t = new Date(e.printedAt).getTime();
    return Number.isFinite(t) && t >= cutoff;
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: string) => UUID_RE.test(value);

export const newId = (): string => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return "u" + Date.now() + Math.random().toString(36).slice(2);
};

function chunk<T>(list: T[], size: number): T[][] {
  const parts: T[][] = [];
  for (let i = 0; i < list.length; i += size) parts.push(list.slice(i, i + size));
  return parts;
}

async function getUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Not signed in");
  return data.user.id;
}

export async function getProfileName(userId: string): Promise<string> {
  const { data } = await supabase
    .from("profiles")
    .select("name")
    .eq("id", userId)
    .maybeSingle();
  return (data?.name as string | undefined) ?? "";
}

/** Return the saved profile name; on first sign-in seed it from signup metadata. */
export async function ensureProfileName(user: {
  id: string;
  user_metadata?: Record<string, unknown> | null;
}): Promise<string> {
  const saved = await getProfileName(user.id);
  if (saved) return saved;
  const metaName =
    typeof user.user_metadata?.["name"] === "string"
      ? (user.user_metadata["name"] as string)
      : "";
  const trimmed = metaName.trim();
  if (trimmed) {
    try {
      await saveProfileName(user.id, trimmed);
    } catch (error) {
      console.error("profile name save failed", error);
    }
  }
  return trimmed;
}

export async function saveProfileName(userId: string, name: string): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .upsert({ id: userId, name: name.trim() });
  if (error) throw error;
}

export type SyncResult = {
  products: Product[];
  history: HistoryEntry[];
  /** local product id -> cloud product id (for cart remapping) */
  remap: Record<string, string>;
};

/**
 * Full two-way merge: uploads this device's local products and print history
 * into the signed-in account, pulls the account's data back down, and returns
 * the merged lists. Matching by product name keeps devices from duplicating
 * the same product when both have synced copies.
 */
export async function syncAll(
  localProducts: Product[],
  localHistory: HistoryEntry[],
): Promise<SyncResult> {
  const userId = await getUserId();

  // Ensure the profile row exists without overwriting the saved name.
  const { error: profileError } = await supabase
    .from("profiles")
    .upsert({ id: userId }, { onConflict: "id", ignoreDuplicates: true });
  if (profileError) throw profileError;

  // ---- Products ----
  const { data: cloudProductRows, error: productsError } = await supabase
    .from("products")
    .select("*")
    .eq("user_id", userId);
  if (productsError) throw productsError;

  const cloudProducts: Product[] = (cloudProductRows ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    price: Number(row.price ?? 0),
    category: (row.category as string) || "Others",
    emoji: (row.emoji as string) || "🧀",
    stock: Number(row.stock ?? 0),
    favorite: Boolean(row.favorite),
    image: (row.image as string | null) ?? undefined,
    platformPrices:
      row.platform_prices && typeof row.platform_prices === "object"
        ? (row.platform_prices as Product["platformPrices"])
        : {},
  }));

  const cloudById = new Map(cloudProducts.map((p) => [p.id, p]));
  const cloudByName = new Map(
    cloudProducts.map((p) => [p.name.trim().toLowerCase(), p]),
  );

  const remap: Record<string, string> = {};
  const seen = new Set<string>();
  const merged: Product[] = [];

  for (const p of localProducts) {
    let id = p.id;
    const sameId = isUuid(p.id) ? cloudById.get(p.id) : undefined;
    const sameName = sameId ? undefined : cloudByName.get(p.name.trim().toLowerCase());
    if (sameId) id = sameId.id;
    else if (sameName) id = sameName.id;
    else if (!isUuid(id)) id = newId();
    if (seen.has(id)) continue;
    seen.add(id);
    if (id !== p.id) remap[p.id] = id;
    merged.push({ ...p, id });
  }

  // Cloud-only products (added on another device) join the local list.
  for (const c of cloudProducts) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    merged.push(c);
  }

  const productRows = merged.map((p) => ({
    id: p.id,
    user_id: userId,
    name: p.name,
    price: p.price,
    stock: p.stock,
    category: p.category,
    emoji: p.emoji,
    favorite: Boolean(p.favorite),
    image: p.image ?? null,
    platform_prices: p.platformPrices ?? {},
  }));
  for (const part of chunk(productRows, 50)) {
    const { error } = await supabase.from("products").upsert(part as never);
    if (error) throw error;
  }

  // ---- Print history ----
  const { data: cloudHistoryRows, error: historyError } = await supabase
    .from("print_history")
    .select("*")
    .eq("user_id", userId)
    .order("printed_at", { ascending: false });
  if (historyError) throw historyError;

  // Keep cloud rows available so historical manual sales are never purged.
  // The client-side retention filter below still hides old printed receipts.

  const cloudHistoryAll: HistoryEntry[] = (cloudHistoryRows ?? []).map((row) => {
    const rawPayload = row.items as unknown;
    // Also accept the short-lived envelope format used by an earlier preview.
    const envelope =
      rawPayload && !Array.isArray(rawPayload) && typeof rawPayload === "object"
        ? (rawPayload as Record<string, unknown>)
        : null;
    const rawLines = Array.isArray(rawPayload)
      ? rawPayload
      : Array.isArray(envelope?.["lines"])
        ? (envelope["lines"] as unknown[])
        : [];
    const firstLine = (rawLines[0] ?? {}) as Record<string, unknown>;
    const inlineSales =
      firstLine["__sales"] && typeof firstLine["__sales"] === "object"
        ? (firstLine["__sales"] as Record<string, unknown>)
        : null;
    const salesMeta = envelope ?? inlineSales;

    const items: HistoryItem[] = rawLines.map((raw) => {
      const item = (raw ?? {}) as Record<string, unknown>;
      return {
        id: String(item["id"] ?? ""),
        name: String(item["name"] ?? ""),
        price: Number(item["price"] ?? 0),
        qty: Number(item["qty"] ?? 1),
      };
    });
    const discount = Math.max(0, Number(salesMeta?.["discount"] ?? 0) || 0);
    const gross = grossHistoryTotal(items);
    const storedTotal = salesMeta?.["total"];
    const total = storedTotal !== undefined && Number.isFinite(Number(storedTotal))
      ? Math.max(0, Number(storedTotal))
      : Math.max(0, gross - discount);

    return {
      id: row.id as string,
      printedAt: row.printed_at as string,
      saleDate: typeof salesMeta?.["saleDate"] === "string" ? (salesMeta["saleDate"] as string) : undefined,
      manualSale: salesMeta?.["manualSale"] === true,
      customerName: (row.customer_name as string) || "—",
      mop: (row.mop as string) || "—",
      items,
      preparedBy:
        typeof salesMeta?.["preparedBy"] === "string"
          ? (salesMeta["preparedBy"] as string)
          : undefined,
      discount,
      total,
      salesTotalsRecorded: Number(salesMeta?.["version"] ?? 0) >= 2,
    };
  });

  const cloudHistory = pruneHistory(cloudHistoryAll);

  const cloudHistoryIds = new Set(cloudHistory.map((e) => e.id));

  const localRows: HistoryEntry[] = pruneHistory(localHistory).map((e) => ({
    ...e,
    id: isUuid(e.id) ? e.id : newId(),
  }));

  const historyRows = localRows.map((e) => ({
    id: e.id,
    user_id: userId,
    printed_at: e.printedAt,
    customer_name: e.customerName,
    mop: e.mop,
    items: serializeHistoryItems(e),
  }));
  for (const part of chunk(historyRows, 50)) {
    const { error } = await supabase.from("print_history").upsert(part as never);
    if (error) throw error;
  }

  const mergedHistory = [...cloudHistory];
  for (const entry of localRows) {
    if (!cloudHistoryIds.has(entry.id)) mergedHistory.push(entry);
  }
  mergedHistory.sort((a, b) => (a.printedAt < b.printedAt ? 1 : -1));

  return { products: merged, history: mergedHistory, remap };
}

/** Upsert only the changed products so deletions from another device survive. */
export async function pushProducts(
  changed: Product[],
  userId: string,
): Promise<void> {
  const rows = changed.map((p) => ({
    id: p.id,
    user_id: userId,
    name: p.name,
    price: p.price,
    stock: p.stock,
    category: p.category,
    emoji: p.emoji,
    favorite: Boolean(p.favorite),
    image: p.image ?? null,
    platform_prices: p.platformPrices ?? {},
  }));
  for (const part of chunk(rows, 50)) {
    const { error } = await supabase.from("products").upsert(part as never);
    if (error) throw error;
  }
}

export async function deleteProductIds(ids: string[]): Promise<void> {
  if (!ids.length) return;
  for (const part of chunk(ids, 50)) {
    const { error } = await supabase.from("products").delete().in("id", part);
    if (error) throw error;
  }
}

export async function pushHistoryEntries(
  entries: HistoryEntry[],
  userId: string,
): Promise<void> {
  const rows = entries.map((e) => ({
    id: e.id,
    user_id: userId,
    printed_at: e.printedAt,
    customer_name: e.customerName,
    mop: e.mop,
    items: serializeHistoryItems(e),
  }));
  for (const part of chunk(rows, 50)) {
    const { error } = await supabase.from("print_history").upsert(part as never);
    if (error) throw error;
  }
}

export async function deleteHistoryIds(ids: string[]): Promise<void> {
  if (!ids.length) return;
  for (const part of chunk(ids, 50)) {
    const { error } = await supabase.from("print_history").delete().in("id", part);
    if (error) throw error;
  }
}
