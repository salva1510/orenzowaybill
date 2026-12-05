import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Minus,
  Plus,
  Pencil,
  Search,
  ShoppingCart,
  Trash2,
  Printer,
  Store,
  X,
  Bluetooth,
  History,
  Star,
  Calendar,
  Download,
  ChevronLeft,
  ChevronRight,
  Zap,
  ImagePlus,
  UserRound,
  Package,
  ArrowRight,
} from "lucide-react";
import { Receipt, type ReceiptData } from "@/components/pos/Receipt";
import { printReceiptViaBluetooth, isBluetoothSupported } from "@/lib/bluetooth-printer";
import { supabase } from "@/integrations/supabase/client";
import { useAuthUser, signOut } from "@/lib/auth-store";
import {
  type Product,
  type HistoryEntry,
  syncAll,
  pushProducts,
  deleteProductIds,
  pushHistoryEntries,
  deleteHistoryIds,
  getProfileName,
  ensureProfileName,
  saveProfileName,
  newId,
  pruneHistory,
  HISTORY_RETENTION_DAYS,
} from "@/lib/cloud-sync";

export const Route = createFileRoute("/pos")({
  head: () => ({
    meta: [
      { title: "Orenzo Cheese POS — Print Receipts" },
      {
        name: "description",
        content:
          "Ring up sales fast and print thermal receipts with whole-number quantities.",
      },
      { property: "og:title", content: "Orenzo Cheese POS — Print Receipts" },
      {
        property: "og:description",
        content:
          "Sell, total, and print a thermal receipt straight from your phone.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const PRODUCTS: Product[] = [];
const SAMPLE_PRODUCT_IDS = new Set(Array.from({ length: 12 }, (_, index) => `p${index + 1}`));

const STORAGE_KEY = "orenzo-products";
const HISTORY_KEY = "orenzo-print-history";

const PRODUCT_CATEGORIES = [
  "Cheese",
  "Spread",
  "Sauce",
  "Chocolates and Biscuits",
  "Personal and Household Goods",
  "Coffee and Drinks",
] as const;

const includesAny = (name: string, words: string[]) =>
  words.some((word) => name.includes(word));

function classifyProductCategory(product: Product): string {
  const name = product.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const existing = product.category?.trim() || "";

  // Preserve an explicit selection from the six available categories.
  if (PRODUCT_CATEGORIES.includes(existing as (typeof PRODUCT_CATEGORIES)[number])) {
    return existing;
  }

  // Convert older saved category names into the new compact category set.
  const legacyCategoryMap: Record<string, string> = {
    "Quickmelt & Processed Cheese": "Cheese",
    "Cheese Spreads": "Spread",
    "Dairy & Cream": "Cheese",
    "Baking Supplies": "Chocolates and Biscuits",
    "Sauces & Condiments": "Sauce",
    "Snacks & Biscuits": "Chocolates and Biscuits",
    Beverages: "Coffee and Drinks",
    Grocery: "Personal and Household Goods",
    "Food Packaging": "Personal and Household Goods",
    "Store Supplies": "Personal and Household Goods",
    "Cleaning & Household": "Personal and Household Goods",
    Dairy: "Cheese",
    Snacks: "Chocolates and Biscuits",
    Packaging: "Personal and Household Goods",
    Frozen: "Personal and Household Goods",
    "Frozen Goods": "Personal and Household Goods",
    "Meat & Seafood": "Personal and Household Goods",
    Meat: "Personal and Household Goods",
    Others: "Personal and Household Goods",
  };

  // Classify by product name so older records also appear under the new labels.
  if (name === "jersey printed" || name === "jersey print") return "Cheese";
  if (includesAny(name, ["soap", "detergent", "dishwash", "fabric conditioner", "hand wash", "foaming hand", "tissue", "trash bag", "garbage bag", "cleaner", "bleach", "disinfectant", "sponge", "bubble wrap", "food tray", "tray", "food container", "takeout", "take away", "packaging", "printed bag", "plastic bag", "paper bag", "cup", "lid", "cling wrap", "aluminum foil", "foil", "sticker label", "thermal paper"])) return "Personal and Household Goods";
  if (includesAny(name, ["coffee", "tea", "juice", "soft drink", "soda", "boba", "milk tea", "beverage", "drink", "banana milk"])) return "Coffee and Drinks";
  if (includesAny(name, ["kewpie", "mayonnaise", "mayo", "ketchup", "mustard", "dressing", "sauce", "salsa", "vinegar", "pesto", "seasoning", "spice", "syrup"])) return "Sauce";
  if (includesAny(name, ["spread", "cream cheese spread"])) return "Spread";
  if (includesAny(name, ["biscuit", "cookie", "chocolate", "toblerone", "cadbury", "pretzel", "cracker", "wafer", "chips", "candy", "snack", "biscoff", "speculoos", "cake mix", "flour", "yeast", "baking", "cake filling", "fruit filling", "paletta", "cocoa powder", "vanilla", "fondant", "sprinkle", "icing", "gelatin"])) return "Chocolates and Biscuits";
  if (includesAny(name, ["cheese", "cheddar", "parmesan", "gouda", "edam", "cheesetub", "cheese tub", "kesomelt", "keso melt", "premium bar", "top chiz", "quickmelt", "quick melt", "melt cheese", "processed cheese", "mozzarella", "burger slice", "cheese slice", "sliced cheese", "easymelt", "easy melt", "milk", "cream", "creamer", "butter", "yogurt", "yoghurt", "margarine", "dairy", "whipping cream", "bear brand"])) return "Cheese";

  return legacyCategoryMap[existing] ?? "Personal and Household Goods";
}

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return pruneHistory(
          parsed.filter(
            (e): e is HistoryEntry =>
              typeof e === "object" && e !== null && typeof e.printedAt === "string",
          ),
        );
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-PH", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Manila",
  });
}

// Calendar day in Manila time — the day a print really belongs to for the owner.
function manilaDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

function manilaToday(): string {
  return manilaDay(new Date().toISOString());
}

// Printed quantity: missing, blank or non-positive still counts as one item.
function itemQty(qty: number): number {
  const q = Number(qty);
  return Number.isFinite(q) && q > 0 ? q : 1;
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-PH", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function loadProducts(): Product[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (product): product is Product =>
            typeof product === "object" &&
            product !== null &&
            typeof product.id === "string" &&
            !SAMPLE_PRODUCT_IDS.has(product.id),
        );
      }
    }
  } catch {
    // ignore
  }
  return PRODUCTS;
}

const peso = (n: number) =>
  "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const readImageFile = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 256;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

type CartItem = { product: Product; qty: number };

type SalesPlatform = "base" | "tiktok" | "shopee" | "lazada" | "instant";

const SALES_PLATFORMS: { id: SalesPlatform; label: string }[] = [
  { id: "base", label: "Base Price" },
  { id: "tiktok", label: "TikTok" },
  { id: "shopee", label: "Shopee" },
  { id: "lazada", label: "Lazada" },
  { id: "instant", label: "Instant" },
];

const parseOptionalPrice = (value: string): number | undefined => {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = Number.parseFloat(trimmed.replace(/[^0-9.]/g, ""));
  return Number.isFinite(parsed) ? Math.max(0, parsed) : undefined;
};

function effectiveProductPrice(product: Product, platform: SalesPlatform): number {
  if (platform === "base") return Math.max(0, Number(product.price) || 0);
  const channelPrice = product.platformPrices?.[platform];
  return typeof channelPrice === "number" && Number.isFinite(channelPrice)
    ? Math.max(0, channelPrice)
    : Math.max(0, Number(product.price) || 0);
}

function Index() {
  const [products, setProducts] = useState<Product[]>(loadProducts);
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(60);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [salesOpen, setSalesOpen] = useState(false);
  const [selectedSalesDay, setSelectedSalesDay] = useState<string | null>(null);
  const [instantOpen, setInstantOpen] = useState(false);
  const [instantDay, setInstantDay] = useState<string | null>(null);
  const [showTotals, setShowTotals] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [stockAddProduct, setStockAddProduct] = useState<Product | null>(null);
  const [stockAddQuantity, setStockAddQuantity] = useState("");
  const [newName, setNewName] = useState("");
  const [newQuantity, setNewQuantity] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newTiktokPrice, setNewTiktokPrice] = useState("");
  const [newShopeePrice, setNewShopeePrice] = useState("");
  const [newLazadaPrice, setNewLazadaPrice] = useState("");
  const [newInstantPrice, setNewInstantPrice] = useState("");
  const [newProductCategory, setNewProductCategory] = useState("Cheese");
  const [nameBold, setNameBold] = useState(true);
  const [nameSize, setNameSize] = useState("base");
  const [nameHighlight, setNameHighlight] = useState("none");
  const [priceBold, setPriceBold] = useState(true);
  const [priceSize, setPriceSize] = useState("lg");
  const [priceHighlight, setPriceHighlight] = useState("none");
  const [newImage, setNewImage] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [categoryEditTarget, setCategoryEditTarget] = useState<Product | null>(null);
  const [categoryEditValue, setCategoryEditValue] = useState("Others");
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState(false);
  const [category, setCategory] = useState("All");
  const [categoryEditProduct, setCategoryEditProduct] = useState<Product | null>(null);
  const [categoryDraft, setCategoryDraft] = useState("Others");
  const [nameEditProduct, setNameEditProduct] = useState<Product | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [nameCategoryDraft, setNameCategoryDraft] = useState("Cheese");
  const [editBasePrice, setEditBasePrice] = useState("");
  const [editTiktokPrice, setEditTiktokPrice] = useState("");
  const [editShopeePrice, setEditShopeePrice] = useState("");
  const [editLazadaPrice, setEditLazadaPrice] = useState("");
  const [editInstantPrice, setEditInstantPrice] = useState("");
  const [salesPlatform, setSalesPlatform] = useState<SalesPlatform>("base");
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  }, [history]);

  // Only the last 7 days of prints are kept, even if the app stays open
  // past midnight — trimming on reopen catches a long-open tab.
  useEffect(() => {
    const trim = () =>
      setHistory((h) => {
        const kept = pruneHistory(h);
        return kept.length === h.length ? h : kept;
      });
    trim();
    document.addEventListener("visibilitychange", trim);
    return () => document.removeEventListener("visibilitychange", trim);
  }, []);

  const categories = useMemo(() => {
    const present = new Set(products.map(classifyProductCategory));
    const ordered = PRODUCT_CATEGORIES.filter((name) => present.has(name));
    const custom = Array.from(present)
      .filter((name) => !PRODUCT_CATEGORIES.includes(name as (typeof PRODUCT_CATEGORIES)[number]))
      .sort((a, b) => a.localeCompare(b));
    return ["All", ...ordered, ...custom];
  }, [products]);

  const confirmStockAdd = () => {
    if (!stockAddProduct) return;
    const quantity = Math.floor(Number.parseInt(stockAddQuantity.replace(/[^0-9]/g, ""), 10) || 0);
    if (quantity <= 0) return;
    const unitPrice = Math.max(0, Number(stockAddProduct.price) || 0);
    const salesAmount = unitPrice * quantity;
    const saleItem = {
      id: stockAddProduct.id,
      name: "Keso Melt 500g",
      price: unitPrice,
      qty: quantity,
    };
    setHistory((entries) => [
      {
        id: newId(),
        printedAt: new Date().toISOString(),
        preparedBy: devicePrintName.trim() || "Unassigned device",
        customerName: "Manual Sale",
        mop: "Manual Sale",
        items: [saleItem],
        discount: 0,
        total: salesAmount,
        salesTotalsRecorded: true,
      },
      ...entries,
    ]);
    setStockAddProduct(null);
    setStockAddQuantity("");
  };

  const addProduct = () => {
    if (!newName.trim()) return;
    const qty = Math.max(0, Number.parseInt(newQuantity.replace(/[^0-9]/g, ""), 10) || 0);
    const price = Math.max(0, Number.parseFloat(newPrice.replace(/[^0-9.]/g, "")) || 0);
    const platformPrices = {
      tiktok: parseOptionalPrice(newTiktokPrice),
      shopee: parseOptionalPrice(newShopeePrice),
      lazada: parseOptionalPrice(newLazadaPrice),
      instant: parseOptionalPrice(newInstantPrice),
    };
    setProducts((ps) => [
      ...ps,
      {
        id: newId(),
        name: newName.trim(),
        price,
        platformPrices: Object.fromEntries(
          Object.entries(platformPrices).filter(([, value]) => value !== undefined),
        ) as Product["platformPrices"],
        stock: qty,
        category: newProductCategory,
        nameBold, nameSize, nameHighlight,
        priceBold, priceSize, priceHighlight,
        emoji: "🧀",
        image: newImage ?? undefined,
      },
    ]);
    setNewName("");
    setNewQuantity("");
    setNewPrice("");
    setNewTiktokPrice("");
    setNewShopeePrice("");
    setNewLazadaPrice("");
    setNewInstantPrice("");
    setNewProductCategory("Cheese");
    setNameBold(true); setNameSize("base"); setNameHighlight("none");
    setPriceBold(true); setPriceSize("lg"); setPriceHighlight("none");
    setNewImage(null);
    setAddOpen(false);
  };

  const saveProductCategory = () => {
    if (!categoryEditTarget) return;
    const id = categoryEditTarget.id;
    setProducts((ps) => ps.map((p) => (p.id === id ? { ...p, category: categoryEditValue } : p)));
    setCart((items) => items.map((item) => item.product.id === id
      ? { ...item, product: { ...item.product, category: categoryEditValue } }
      : item));
    setCategoryEditTarget(null);
  };

  const removeProduct = (id: string) => {
    setProducts((ps) => ps.filter((p) => p.id !== id));
    setCart((c) => c.filter((i) => i.product.id !== id));
  };

  const DELETE_PIN = "8080";
  const confirmDeleteProduct = () => {
    if (!deleteTarget) return;
    if (pinInput !== DELETE_PIN) {
      setPinError(true);
      return;
    }
    removeProduct(deleteTarget.id);
    setDeleteTarget(null);
    setPinInput("");
    setPinError(false);
  };

  const toggleFavorite = (id: string) => {
    setProducts((ps) => ps.map((p) => (p.id === id ? { ...p, favorite: !p.favorite } : p)));
  };

  const openCategoryEditor = (product: Product) => {
    setCategoryEditProduct(product);
    setCategoryDraft(classifyProductCategory(product));
  };

  const openNameEditor = (product: Product) => {
    setNameEditProduct(product);
    setNameDraft(product.name);
    setNameCategoryDraft(classifyProductCategory(product));
    setEditBasePrice(String(product.price ?? 0));
    setEditTiktokPrice(product.platformPrices?.tiktok === undefined ? "" : String(product.platformPrices.tiktok));
    setEditShopeePrice(product.platformPrices?.shopee === undefined ? "" : String(product.platformPrices.shopee));
    setEditLazadaPrice(product.platformPrices?.lazada === undefined ? "" : String(product.platformPrices.lazada));
    setEditInstantPrice(product.platformPrices?.instant === undefined ? "" : String(product.platformPrices.instant));
  };

  const saveProductName = () => {
    if (!nameEditProduct) return;
    const nextName = nameDraft.trim();
    if (!nextName) return;
    const productId = nameEditProduct.id;
    const previousCategory = classifyProductCategory(nameEditProduct);
    const nextBasePrice = Math.max(0, Number.parseFloat(editBasePrice.replace(/[^0-9.]/g, "")) || 0);
    const nextPlatformPrices = {
      tiktok: parseOptionalPrice(editTiktokPrice),
      shopee: parseOptionalPrice(editShopeePrice),
      lazada: parseOptionalPrice(editLazadaPrice),
      instant: parseOptionalPrice(editInstantPrice),
    };
    const savedPlatformPrices = Object.fromEntries(
      Object.entries(nextPlatformPrices).filter(([, value]) => value !== undefined),
    ) as Product["platformPrices"];
    const updatedProduct = {
      ...nameEditProduct,
      name: nextName,
      category: nameCategoryDraft,
      price: nextBasePrice,
      platformPrices: savedPlatformPrices,
    };
    setProducts((ps) =>
      ps.map((p) => p.id === productId ? updatedProduct : p),
    );
    setCart((items) =>
      items.map((item) =>
        item.product.id === productId
          ? {
              ...item,
              product: {
                ...item.product,
                ...updatedProduct,
                price: effectiveProductPrice(updatedProduct, salesPlatform),
              },
            }
          : item,
      ),
    );
    if (category !== "All" && category === previousCategory && nameCategoryDraft !== previousCategory) {
      setCategory("All");
    }
    setNameEditProduct(null);
    setNameDraft("");
    setNameCategoryDraft("Cheese");
    setEditBasePrice("");
    setEditTiktokPrice("");
    setEditShopeePrice("");
    setEditLazadaPrice("");
    setEditInstantPrice("");
  };

  const saveCategoryEditProduct = () => {
    if (!categoryEditProduct) return;
    const previousCategory = classifyProductCategory(categoryEditProduct);
    setProducts((ps) =>
      ps.map((p) =>
        p.id === categoryEditProduct.id ? { ...p, category: categoryDraft } : p,
      ),
    );
    if (category !== "All" && category === previousCategory) setCategory("All");
    setCategoryEditProduct(null);
  };

  const setProductImage = (id: string, image: string) => {
    setProducts((ps) => ps.map((p) => (p.id === id ? { ...p, image } : p)));
    setCart((items) =>
      items.map((item) =>
        item.product.id === id ? { ...item, product: { ...item.product, image } } : item,
      ),
    );
  };

  const pickProductImage = (id: string) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (file) setProductImage(id, await readImageFile(file));
    };
    input.click();
  };

  const setProductPrice = (id: string, price: number) => {
    const nextPrice = Math.max(0, price);
    setProducts((ps) => ps.map((p) => (p.id === id ? { ...p, price: nextPrice } : p)));
    setCart((items) =>
      items.map((item) =>
        item.product.id === id
          ? { ...item, product: { ...item.product, price: nextPrice } }
          : item,
      ),
    );
  };

  const favorites = useMemo(() => products.filter((p) => p.favorite), [products]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [customerName, setCustomerName] = useState("");
  const [mop, setMop] = useState("");
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [btStatus, setBtStatus] = useState<"idle" | "printing">("idle");
  const [btError, setBtError] = useState<string | null>(null);

  // ---- Account & cloud sync ----
  const navigate = useNavigate();
  const user = useAuthUser();
  const [accountOpen, setAccountOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [devicePrintName, setDevicePrintName] = useState(() => localStorage.getItem("orenzo-device-print-name") || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Packers (non-admin accounts) get their own home: the packing orders list.
  useEffect(() => {
    if (!user) return;
    let alive = true;
    void supabase
      .rpc("has_role", { _user_id: user.id, _role: "admin" })
      .then(({ data, error }) => {
        if (alive && !error && data === false) void navigate({ to: "/orders", replace: true });
      });
    return () => {
      alive = false;
    };
  }, [user, navigate]);

  const productsRef = useRef(products);
  const historyRef = useRef(history);
  useEffect(() => {
    productsRef.current = products;
    historyRef.current = history;
  }, [products, history]);

  const syncingRef = useRef(false);
  const readyRef = useRef(false);
  const lastSyncedUserIdRef = useRef<string | null>(null);
  const prevProductsRef = useRef<Map<string, string>>(new Map());
  const syncedHistoryIdsRef = useRef<Set<string>>(new Set());

  // First sync after sign-in: preserve and upload this device's local
  // catalog while pulling the account's cloud catalog down. Never skip local
  // products based on a device-local version flag: a newly signed-in device
  // may be the only place where legacy products still exist.
  useEffect(() => {
    if (!user || syncingRef.current) return;
    if (lastSyncedUserIdRef.current === user.id) return;
    lastSyncedUserIdRef.current = user.id;
    syncingRef.current = true;
    readyRef.current = false;
    (async () => {
      try {
        const result = await syncAll(productsRef.current, historyRef.current);
        if (Object.keys(result.remap).length) {
          setCart((items) =>
            items.map((i) => ({
              ...i,
              product: { ...i.product, id: result.remap[i.product.id] ?? i.product.id },
            })),
          );
        }
        const categorizedProducts = result.products.map((product) => ({
          ...product,
          category: classifyProductCategory(product),
        }));
        setProducts(categorizedProducts);
        setHistory(result.history);
        syncedHistoryIdsRef.current = new Set(result.history.map((e) => e.id));
        prevProductsRef.current = new Map(result.products.map((p) => [p.id, JSON.stringify(p)]));
        readyRef.current = true;
        setProfileName(await ensureProfileName(user));
        setSyncError(null);
      } catch (err) {
        console.error("Sync failed", err);
        const syncErr = err as {
          message?: string;
          code?: string;
          details?: string;
          hint?: string;
        };
        const diagnostic = [
          syncErr.code ? `Code: ${syncErr.code}` : "",
          syncErr.message || (err instanceof Error ? err.message : String(err)),
          syncErr.details ? `Details: ${syncErr.details}` : "",
          syncErr.hint ? `Hint: ${syncErr.hint}` : "",
        ].filter(Boolean).join(" | ");
        setSyncError(
          `Sync failed — products remain saved on this device. Error: ${diagnostic || "Unknown error"}`,
        );
      } finally {
        syncingRef.current = false;
      }
    })();
  }, [user]);

  // Signed in: push changed products up (changed rows only, so records deleted
  // on another device are not resurrected) and delete removed ones. The prev
  // snapshot is seeded by the sync, so the sync's own setState never pushes.
  useEffect(() => {
    if (!user || !readyRef.current || syncingRef.current) return;
    const prev = prevProductsRef.current;
    const removed = Array.from(prev.keys()).filter((id) => !products.some((p) => p.id === id));
    const changed = products.filter((p) => prev.get(p.id) !== JSON.stringify(p));
    prevProductsRef.current = new Map(products.map((p) => [p.id, JSON.stringify(p)]));
    if (removed.length) void deleteProductIds(removed).catch((e) => console.error(e));
    if (changed.length) void pushProducts(changed, user.id).catch((e) => console.error(e));
  }, [user, products]);

  // Signed in: push new print records up and delete removed ones. The synced
  // id set is seeded by the sync, so the sync's own setState never pushes.
  useEffect(() => {
    if (!user || !readyRef.current || syncingRef.current) return;
    const prev = syncedHistoryIdsRef.current;
    const removed = Array.from(prev).filter((id) => !history.some((e) => e.id === id));
    const fresh = history.filter((e) => !prev.has(e.id));
    console.info("[sync-debug] history effect", { ready: readyRef.current, syncing: syncingRef.current, freshCount: fresh.length, historyCount: history.length });
    syncedHistoryIdsRef.current = new Set(history.map((e) => e.id));
    if (removed.length) void deleteHistoryIds(removed).catch((e) => console.error(e));
    if (fresh.length) void pushHistoryEntries(fresh, user.id).catch((e) => console.error(e));
  }, [user, history]);

  const saveName = async () => {
    const cleanName = devicePrintName.trim();
    if (!cleanName) return;
    setSavingProfile(true);
    try {
      localStorage.setItem("orenzo-device-print-name", cleanName);
      setDevicePrintName(cleanName);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 1500);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSignOut = async () => {
    setAccountOpen(false);
    readyRef.current = false;
    prevProductsRef.current = new Map();
    syncedHistoryIdsRef.current = new Set();
    setProfileName("");
    setSyncError(null);
    await signOut();
    void navigate({ to: "/" });
  };

  const printBluetooth = async (data: ReceiptData) => {
    setBtError(null);
    setBtStatus("printing");
    try {
      await printReceiptViaBluetooth(data);
    } catch (err) {
      setBtError(err instanceof Error ? err.message : "Print failed. Please try again.");
    } finally {
      setBtStatus("idle");
    }
  };

  const filtered = useMemo(
    () =>
      products.filter(
        (p) =>
          (category === "All" || classifyProductCategory(p) === category) &&
          p.name.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [query, category, products],
  );

  const subtotal = cart.reduce((s, i) => s + i.product.price * i.qty, 0);
  const total = Math.max(0, subtotal - discount);
  const totalQty = cart.reduce((s, i) => s + i.qty, 0);

  // Quantity is stored as a whole number only.
  const setQty = (id: string, qty: number) => {
    const n = Math.trunc(qty);
    setCart((c) =>
      n <= 0
        ? c.filter((i) => i.product.id !== id)
        : c.map((i) => (i.product.id === id ? { ...i, qty: n } : i)),
    );
  };

  const addToCart = (p: Product) => {
    const pricedProduct = { ...p, price: effectiveProductPrice(p, salesPlatform) };
    setCart((c) => {
      const existing = c.find((i) => i.product.id === p.id);
      return existing
        ? c.map((i) => (i.product.id === p.id ? { ...i, qty: i.qty + 1 } : i))
        : [...c, { product: pricedProduct, qty: 1 }];
    });
  };

  // After totaling, print straight away via Bluetooth where supported.
  const checkout = () => {
    if (!cart.length) return;
    const data: ReceiptData = {
      storeName: "Orenzo Cheese",
      customerName: customerName.trim() || "—",
      mop: mop || "—",
      items: cart.map((i) => ({
        id: i.product.id,
        name: i.product.name,
        price: i.product.price,
        qty: Math.trunc(i.qty),
      })),
    };
    setReceipt(data);
    setCartOpen(false);
    setHistory((h) => [
      {
        id: newId(),
        printedAt: new Date().toISOString(),
        preparedBy: devicePrintName.trim() || "Unassigned device",
        customerName: data.customerName,
        mop: data.mop,
        items: data.items,
        discount: Math.max(0, subtotal - total),
        total,
        salesTotalsRecorded: true,
      },
      ...h,
    ]);
    if (isBluetoothSupported()) {
      void printBluetooth(data);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (entry) =>
        entry.customerName.toLowerCase().includes(q) ||
        entry.mop.toLowerCase().includes(q) ||
        entry.items.some((item) => item.name.toLowerCase().includes(q)),
    );
  }, [history, historyQuery]);

  const groupedHistory = useMemo(() => {
    let shown = 0;
    const groups = new Map<string, HistoryEntry[]>();
    for (const entry of filteredHistory) {
      if (shown++ >= historyLimit) break;
      const label = dayLabel(entry.printedAt);
      const list = groups.get(label);
      if (list) list.push(entry);
      else groups.set(label, [entry]);
    }
    return Array.from(groups.entries());
  }, [filteredHistory, historyLimit]);

  // Per-day totals: item name -> total qty printed that day.
  const dayTotals = useMemo(() => {
    const groups = new Map<string, { items: Map<string, number>; totalQty: number }>();
    for (const entry of filteredHistory) {
      const label = dayLabel(entry.printedAt);
      let group = groups.get(label);
      if (!group) {
        group = { items: new Map(), totalQty: 0 };
        groups.set(label, group);
      }
      for (const item of entry.items) {
        const name = (item.name || "Unknown").trim();
        if (!name) continue;
        const qty = itemQty(item.qty);
        group.items.set(name, (group.items.get(name) ?? 0) + qty);
        group.totalQty += qty;
      }
    }
    return Array.from(groups.entries()).map(
      ([day, { items, totalQty }]) => [
        day,
        Array.from(items.entries()).sort((a, b) => b[1] - a[1]),
        totalQty,
      ] as const,
    );
  }, [filteredHistory]);

  // Grand totals across all filtered records.
  const grandTotals = useMemo(() => {
    const items = new Map<string, number>();
    let totalQty = 0;
    for (const entry of filteredHistory) {
      for (const item of entry.items) {
        const name = (item.name || "Unknown").trim();
        if (!name) continue;
        const qty = itemQty(item.qty);
        items.set(name, (items.get(name) ?? 0) + qty);
        totalQty += qty;
      }
    }
    return {
      items: Array.from(items.entries()).sort((a, b) => b[1] - a[1]),
      totalQty,
      receipts: filteredHistory.length,
    };
  }, [filteredHistory]);

  // Daily summary per item: one card grid per Manila calendar day, largest qty first.
  const dailySummary = useMemo(() => {
    const groups = new Map<string, Map<string, number>>();
    for (const entry of history) {
      const key = manilaDay(entry.printedAt);
      if (!key) continue;
      let items = groups.get(key);
      if (!items) {
        items = new Map();
        groups.set(key, items);
      }
      for (const item of entry.items) {
        const name = (item.name || "Unknown").trim();
        if (!name) continue;
        items.set(name, (items.get(name) ?? 0) + itemQty(item.qty));
      }
    }
    return Array.from(groups.entries())
      .map(([day, items]) => {
        const list = Array.from(items.entries()).sort((a, b) => b[1] - a[1]);
        return {
          day,
          items: list,
          total: list.reduce((sum, [, qty]) => sum + qty, 0),
        };
      })
      .filter((d) => d.items.length > 0)
      .sort((a, b) => (a.day < b.day ? 1 : -1));
  }, [history]);

  // Sales analytics grouped by Manila calendar day.
  const dailySales = useMemo(() => {
    const groups = new Map<string, { receipts: number; items: Map<string, { name: string; price: number; qty: number; amount: number }>; gross: number; discount: number; total: number; legacyReceipts: number }>();
    for (const entry of history) {
      const day = manilaDay(entry.printedAt);
      if (!day) continue;
      let group = groups.get(day);
      if (!group) {
        group = { receipts: 0, items: new Map(), gross: 0, discount: 0, total: 0, legacyReceipts: 0 };
        groups.set(day, group);
      }
      group.receipts += 1;
      let receiptGross = 0;
      for (const item of entry.items) {
        const name = (item.name || "Unknown").trim();
        const price = Math.max(0, Number(item.price) || 0);
        const qty = itemQty(item.qty);
        const amount = price * qty;
        receiptGross += amount;
        const key = `${name}::${price}`;
        const previous = group.items.get(key);
        group.items.set(key, { name, price, qty: (previous?.qty ?? 0) + qty, amount: (previous?.amount ?? 0) + amount });
      }
      const discount = entry.salesTotalsRecorded === true ? Math.max(0, Number(entry.discount) || 0) : 0;
      const total = entry.salesTotalsRecorded === true && Number.isFinite(Number(entry.total))
        ? Math.max(0, Number(entry.total))
        : Math.max(0, receiptGross - discount);
      group.gross += receiptGross;
      group.discount += discount;
      group.total += total;
      if (entry.salesTotalsRecorded !== true) group.legacyReceipts += 1;
    }
    return Array.from(groups.entries()).map(([day, group]) => ({
      day,
      receipts: group.receipts,
      items: Array.from(group.items.values()).sort((a, b) => b.amount - a.amount),
      gross: group.gross,
      discount: group.discount,
      total: group.total,
      legacyReceipts: group.legacyReceipts,
    })).sort((a, b) => (a.day < b.day ? 1 : -1));
  }, [history]);

  // Instant payment/print totals grouped by day for the Instant detail panel.
  const instantSummary = useMemo(() => {
    const groups = new Map<string, Map<string, number>>();
    for (const entry of history) {
      if (entry.mop.trim().toLowerCase() !== "instant") continue;
      const day = manilaDay(entry.printedAt);
      if (!day) continue;
      let items = groups.get(day);
      if (!items) { items = new Map(); groups.set(day, items); }
      for (const item of entry.items) {
        const name = (item.name || "Unknown").trim();
        if (name) items.set(name, (items.get(name) ?? 0) + itemQty(item.qty));
      }
    }
    return Array.from(groups.entries()).map(([day, items]) => {
      const list = Array.from(items.entries()).map(([name, qty]) => ({ name, qty }));
      return { day, items: list, total: list.reduce((sum, item) => sum + item.qty, 0) };
    }).sort((a, b) => (a.day < b.day ? 1 : -1));
  }, [history]);

  const instantCurrent = instantSummary.find((day) => day.day === instantDay) ?? instantSummary[0] ?? null;

  // Header totals for the current Manila calendar day.
  const todayItems = useMemo(() => {
    const today = manilaToday();
    return history.reduce(
      (sum, entry) =>
        manilaDay(entry.printedAt) === today
          ? sum + entry.items.reduce((itemSum, item) => itemSum + itemQty(item.qty), 0)
          : sum,
      0,
    );
  }, [history]);

  const todaySales = useMemo(() => {
    const today = manilaToday();
    return history.reduce((sum, entry) => {
      if (manilaDay(entry.printedAt) !== today) return sum;
      const gross = entry.items.reduce(
        (itemSum, item) => itemSum + Math.max(0, Number(item.price) || 0) * itemQty(item.qty),
        0,
      );
      const total = entry.salesTotalsRecorded === true && Number.isFinite(Number(entry.total))
        ? Math.max(0, Number(entry.total))
        : Math.max(0, gross - Math.max(0, Number(entry.discount) || 0));
      return sum + total;
    }, 0);
  }, [history]);

  const todayInstant = useMemo(() => {
    const today = manilaToday();
    return history.filter(
      (entry) => manilaDay(entry.printedAt) === today && entry.mop.trim().toLowerCase() === "instant",
    ).length;
  }, [history]);

  const downloadExcelTable = (rows: string[][], filename: string) => {
    const escapeHtml = (value: string) =>
      value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const tableRows = rows.map((row, index) =>
      `<tr>${row.map((cell) =>
        `<td style="border:1px solid #cbd5e1;padding:8px 10px;vertical-align:top;white-space:normal;overflow-wrap:anywhere;mso-wrap-text:yes;">${escapeHtml(cell)}</td>`,
      ).join("")}</tr>`,
    ).join("");
    const html = `<html><head><meta charset="UTF-8"></head><body>
      <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11pt;table-layout:fixed;width:100%">
        <colgroup><col style="width:120px"><col style="width:320px"><col style="width:90px"></colgroup>
        <thead><tr>${rows[0].map((cell) => `<th style="background:#064e3b;color:#ffffff;border:1px solid #064e3b;padding:10px;text-align:left;white-space:normal;overflow-wrap:anywhere;">${escapeHtml(cell)}</th>`).join("")}</tr></thead>
        <tbody>${tableRows.slice(tableRows.indexOf("</tr>") + 5)}</tbody>
      </table></body></html>`;
    const blob = new Blob(["\\uFEFF", html], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadDaySummaryCsv = (day: (typeof dailySummary)[number]) => {
    const rows = [
      ["Date", "Item", "Qty"],
      ...day.items.map(([name, qty]) => [day.day, name, String(qty)]),
      ["", "TOTAL ITEMS", String(day.total)],
    ];
    downloadExcelTable(rows, `total-items-${day.day}.xls`);
  };

  const downloadSummaryCsv = () => {
    const rows = [
      ["Date", "Item", "Qty"],
      ...dailySummary.flatMap((day) => day.items.map(([name, qty]) => [day.day, name, String(qty)])),
    ];
    downloadExcelTable(rows, `total-items-all-days-${manilaToday()}.xls`);
  };

  const newSale = () => {
    setReceipt(null);
    setCart([]);
    setDiscount(0);
    setCustomerName("");
    setMop("");
    setCartOpen(false);
  };

  return (
    <div className="min-h-screen w-full min-w-0 max-w-full overflow-x-hidden bg-background pb-28">
      <header className="sticky top-0 z-20 border-b border-amber-300/30 bg-brand-gradient px-4 pt-5 pb-4 text-primary-foreground shadow-[0_12px_32px_rgba(8,35,25,0.22)]">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-200/30 bg-white/10 text-amber-200 shadow-inner">
            <Store className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs opacity-80">New Sale</p>
            <h1 className="text-lg font-bold">Orenzo Cheese</h1>
          </div>
          <button
            onClick={() => setAddOpen(true)}
            className="flex shrink-0 items-center gap-2 rounded-full border border-amber-200/60 bg-gradient-to-b from-amber-200 to-amber-400 px-5 py-3 text-sm font-extrabold text-emerald-950 shadow-[0_5px_18px_rgba(0,0,0,0.18)] transition hover:brightness-105 active:scale-95"
          >
            <Plus className="h-5 w-5" />
            <span>Add Product</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {user && (
            <Link
              to="/orders"
              className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.09] px-2 py-3 text-sm font-semibold shadow-inner backdrop-blur-sm"
            >
              <Package className="h-5 w-5" />
              Orders
            </Link>
          )}
          <button
            onClick={() => setAccountOpen(true)}
            className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl bg-primary-foreground/15 px-2 py-3 text-sm font-semibold"
          >
            <UserRound className="h-5 w-5" />
            Account
          </button>
          <button
            onClick={() => setSummaryOpen(true)}
            className="flex min-h-[64px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.09] px-2 py-2 shadow-inner backdrop-blur-sm"
          >
            <span className="text-[11px] opacity-80">Total Items</span>
            <span className="text-base font-extrabold tabular-nums">{todayItems}</span>
          </button>
          <button
            onClick={() => setSalesOpen(true)}
            className="flex min-h-[64px] flex-col items-center justify-center rounded-2xl bg-primary-foreground/15 px-2 py-2"
          >
            <span className="text-[11px] opacity-80">Total Sales</span>
            <span className="text-sm font-extrabold tabular-nums">{peso(todaySales)}</span>
          </button>
          <button
            onClick={() => setInstantOpen(true)}
            className="flex min-h-[64px] flex-col items-center justify-center rounded-2xl bg-primary-foreground/15 px-2 py-2"
          >
            <span className="flex items-center gap-1 text-[11px] opacity-80"><Zap className="h-3 w-3" /> Instant</span>
            <span className="text-base font-extrabold tabular-nums">{todayInstant}</span>
          </button>
          <button
            onClick={() => setHistoryOpen(true)}
            className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl bg-primary-foreground/15 px-2 py-3 text-sm font-semibold"
          >
            <History className="h-5 w-5" />
            History
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-white/15 bg-white px-4 py-3 text-foreground shadow-[0_8px_24px_rgba(0,0,0,0.14)]">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products..."
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
      </header>


      <div className="flex items-center gap-2 overflow-x-auto bg-background px-4 pt-2 pb-1">
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Price list</span>
        {SALES_PLATFORMS.map((platform) => (
          <button
            key={platform.id}
            type="button"
            onClick={() => setSalesPlatform(platform.id)}
            disabled={cart.length > 0 && salesPlatform !== platform.id}
            aria-pressed={salesPlatform === platform.id}
            title={cart.length > 0 && salesPlatform !== platform.id ? "Start a new sale before changing the price list" : ""}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              salesPlatform === platform.id
                ? "border-transparent bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground"
            }`}
          >
            {platform.label}
          </button>
        ))}
      </div>

      <nav className="flex gap-2 overflow-x-auto border-b border-border/70 bg-background/95 px-4 py-3.5 shadow-[0_4px_14px_rgba(25,50,35,0.04)]">
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              category === c
                ? "border-emerald-950 bg-emerald-900 text-amber-100 shadow-md shadow-emerald-950/15"
                : "border-border bg-white text-foreground/75 hover:border-amber-400 hover:text-emerald-900"
            }`}
          >
            {c}
          </button>
        ))}
      </nav>

      {favorites.length > 0 && (
        <section className="px-4 pb-3">
          <div className="mb-3 flex items-center gap-2">
            <Star className="h-3.5 w-3.5 fill-primary text-primary" />
            <h2 className="text-[11px] font-extrabold tracking-[0.16em] text-emerald-950 uppercase">
              Favorites
            </h2>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {favorites.map((p) => {
              const inCart = cart.find((i) => i.product.id === p.id)?.qty ?? 0;
              return (
                <button
                  key={p.id}
                  onClick={() => addToCart(p)}
                  className="relative flex shrink-0 items-center gap-2 rounded-full border border-border bg-card py-2 pr-4 pl-2.5 shadow-card transition-transform active:scale-[0.97]"
                >
                  {p.image ? (
                    <img src={p.image} alt="" className="h-6 w-6 rounded-full object-cover" />
                  ) : (
                    <span className="text-xl">{p.emoji || "🧀"}</span>
                  )}
                  <span className="max-w-28 truncate text-xs font-semibold text-card-foreground">
                    {p.name}
                  </span>
                  {inCart > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular-nums">
                      {inCart}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <main className="grid grid-cols-4 gap-2 px-2 pb-8 pt-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {filtered.map((p) => {
          const inCart = cart.find((i) => i.product.id === p.id)?.qty ?? 0;
          return (
            <button
              key={p.id}
              onClick={() => addToCart(p)}
              className="group relative flex min-w-0 flex-col overflow-hidden rounded-[1.25rem] border border-emerald-900/10 bg-gradient-to-b from-white via-white to-[#f0f8f1] text-left shadow-[0_7px_20px_rgba(20,55,38,0.10)] ring-1 ring-white transition-all duration-200 hover:-translate-y-1 hover:border-amber-400/70 hover:shadow-[0_12px_26px_rgba(20,55,38,0.14)] active:scale-[0.98]"
            >
              <span
                role="button"
                tabIndex={0}
                aria-label={`Delete ${p.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setPinInput("");
                  setPinError(false);
                  setDeleteTarget(p);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.stopPropagation();
                    setPinInput("");
                    setPinError(false);
                    setDeleteTarget(p);
                  }
                }}
                className="absolute left-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/70 bg-white/90 text-muted-foreground shadow-lg backdrop-blur-md transition hover:bg-white"
              >
                <Trash2 className="h-4 w-4" />
              </span>
              {inCart > 0 && (
                <span className="absolute top-2 right-2 z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground tabular-nums">
                  {inCart}
                </span>
              )}
              <span
                role="button"
                tabIndex={0}
                aria-label={`Edit category for ${p.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setCategoryEditTarget(p);
                  setCategoryEditValue(p.category || "Others");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    setCategoryEditTarget(p);
                    setCategoryEditValue(p.category || "Others");
                  }
                }}
                className="absolute top-10 right-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-background/90 text-muted-foreground shadow-card"
                title="Edit category"
              >
                <Pencil className="h-3.5 w-3.5" />
              </span>
              <span className="relative flex aspect-square w-full items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_18%_18%,rgba(255,255,255,0.95),transparent_35%),linear-gradient(135deg,#fce7bd_0%,#f7f2df_42%,#dceee2_100%)] text-4xl sm:text-5xl after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:bg-gradient-to-r after:from-amber-300 after:via-emerald-500 after:to-teal-400">
                {p.image ? (
                  <img src={p.image} alt={p.name} className="h-full w-full object-contain p-2.5 drop-shadow-[0_7px_7px_rgba(20,40,25,0.12)] transition-transform duration-300 group-hover:scale-[1.07]" />
                ) : (
                  p.emoji || "🧀"
                )}
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={`Change image for ${p.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    pickProductImage(p.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.stopPropagation();
                      pickProductImage(p.id);
                    }
                  }}
                  className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full border border-white/70 bg-white/90 text-muted-foreground shadow-md backdrop-blur-md transition hover:bg-white"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                </span>
              </span>
              <div className="flex w-full min-w-0 items-start gap-1">
                <span className={`line-clamp-2 min-h-[2.4rem] min-w-0 flex-1 whitespace-normal break-words [overflow-wrap:anywhere] border-t border-emerald-900/5 bg-gradient-to-r from-[#f1f8f1] via-white to-[#fff8e8] px-3 pt-3 text-[13px] leading-snug text-emerald-950 sm:text-sm ${p.nameBold === false ? "font-medium" : "font-extrabold"} ${p.nameHighlight === "yellow" ? "bg-yellow-100 text-yellow-950" : p.nameHighlight === "blue" ? "bg-blue-50 text-blue-950" : p.nameHighlight === "green" ? "bg-emerald-50 text-emerald-950" : ""}`}>
                  {p.name}
                </span>
                <span
                  role="button"
                  tabIndex={0}
                  title="Edit product name"
                  aria-label={`Edit product name: ${p.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    openNameEditor(p);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.stopPropagation();
                      openNameEditor(p);
                    }
                  }}
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
                >
                  <Pencil className="h-3 w-3" />
                </span>
              </div>
              <span
                role="button"
                tabIndex={0}
                title="Tap to change category"
                aria-label={`Change category for ${p.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  openCategoryEditor(p);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.stopPropagation();
                    openCategoryEditor(p);
                  }
                }}
                className="mt-1 inline-flex max-w-full self-start rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary"
              >
                <span className="truncate">{classifyProductCategory(p)} · Edit</span>
              </span>
              <span className="mt-auto flex w-full items-center justify-between gap-1 px-1.5 pb-2 pt-2 sm:gap-1.5 sm:px-3 sm:pb-3">
                <span className="inline-flex min-w-0 items-center gap-1 rounded-full border border-emerald-200/80 bg-gradient-to-r from-emerald-100 to-teal-50 px-2.5 py-1.5 text-[9px] font-extrabold uppercase tracking-wider text-emerald-950 shadow-sm sm:text-[10px]">
                  <Plus className="h-3 w-3 shrink-0" />
                  <span className="truncate">Tap to add</span>
                </span>
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={p.favorite ? `Remove ${p.name} from favorites` : `Mark ${p.name} as favorite`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(p.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.stopPropagation();
                      toggleFavorite(p.id);
                    }
                  }}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition ${p.favorite ? "border-amber-300 bg-gradient-to-br from-amber-100 to-yellow-50 shadow-sm" : "border-emerald-950/10 bg-white"}`}
                >
                  <Star className={`h-3.5 w-3.5 ${p.favorite ? "fill-amber-400 text-amber-500" : "text-emerald-900/50"}`} />
                </span>
              </span>
            </button>
          );
        })}
        {!filtered.length && (
          <div className="col-span-full flex flex-col items-center py-10 text-center">
            <p className="text-sm font-semibold text-foreground">No products yet</p>
            <p className="mt-1 text-xs text-muted-foreground">Add your own products to start selling.</p>
            <button
              onClick={() => setAddOpen(true)}
              className="mt-4 flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"
            >
              <Plus className="h-4 w-4" />
              Add Product
            </button>
          </div>
        )}
      </main>

      {/* Bottom bar */}
      {cart.length > 0 && !cartOpen && !receipt && (
        <button
          onClick={() => setCartOpen(true)}
          className="fixed inset-x-4 bottom-4 z-30 flex items-center justify-between rounded-2xl bg-primary px-5 py-4 text-primary-foreground shadow-card"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <ShoppingCart className="h-4 w-4" />
            {totalQty} item{totalQty > 1 ? "s" : ""}
          </span>
          <span className="text-base font-bold tabular-nums">{peso(total)}</span>
        </button>
      )}

      {/* Cart sheet */}
      {cartOpen && !receipt && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end bg-emerald-950/45 backdrop-blur-[2px]">
          <div className="max-h-[90vh] overflow-y-auto rounded-t-[2rem] border-t-4 border-amber-400 bg-[linear-gradient(180deg,#fffaf0_0%,#f1f7ef_100%)] p-4 shadow-[0_-16px_50px_rgba(2,44,34,0.2)]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold">Current Order</h2>
              <button
                onClick={() => setCartOpen(false)}
                className="rounded-full bg-secondary p-2 text-secondary-foreground"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              {cart.map(({ product, qty }) => (
                <div
                  key={product.id}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3"
                >
                  <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-secondary text-xl">
                    {product.image ? (
                      <img src={product.image} alt="" className="h-full w-full object-cover" />
                    ) : (
                      product.emoji
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{product.name}</p>
                    <label className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <span>₱</span>
                      <input
                        aria-label={`Price for ${product.name}`}
                        inputMode="decimal"
                        value={product.price || ""}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9.]/g, "");
                          setProductPrice(product.id, Number.parseFloat(cleaned) || 0);
                        }}
                        className="w-24 rounded border border-border bg-background px-2 py-1 text-xs font-semibold text-foreground tabular-nums outline-none"
                      />
                      <span>× {qty}</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setQty(product.id, qty - 1)}
                      className="rounded-lg bg-secondary p-1.5 text-secondary-foreground"
                      aria-label="Decrease"
                    >
                      {qty === 1 ? <Trash2 className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
                    </button>
                    <input
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={qty}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^0-9]/g, "");
                        setQty(product.id, digits ? Number.parseInt(digits, 10) : 0);
                      }}
                      className="w-10 rounded-lg border border-border bg-background py-1 text-center text-sm font-semibold tabular-nums outline-none"
                    />
                    <button
                      onClick={() => setQty(product.id, qty + 1)}
                      className="rounded-lg bg-primary p-1.5 text-primary-foreground"
                      aria-label="Increase"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-2xl border border-border bg-card p-4 text-sm">
              <label className="text-xs font-semibold text-muted-foreground">Customer Name</label>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Enter customer name"
                className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>

            <div className="mt-4 rounded-2xl border border-border bg-card p-4 text-sm">
              <label className="text-xs font-semibold text-muted-foreground">MOP</label>
              <input
                value={mop}
                onChange={(e) => setMop(e.target.value)}
                placeholder="e.g. TikTok, Shopee, Lazada"
                className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {["TikTok", "Shopee", "Lazada", "Instant"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setMop(c)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      mop === c
                        ? "border-transparent bg-primary text-primary-foreground"
                        : "border-border bg-secondary text-secondary-foreground"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-2 rounded-2xl border border-border bg-card p-4 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal ({totalQty} items)</span>
                <span className="tabular-nums">{peso(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Discount</span>
                <input
                  inputMode="decimal"
                  value={discount || ""}
                  placeholder="0"
                  onChange={(e) =>
                    setDiscount(Number.parseFloat(e.target.value.replace(/[^0-9.]/g, "")) || 0)
                  }
                  className="w-24 rounded-lg border border-border bg-background px-2 py-1 text-right tabular-nums outline-none"
                />
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                <span>Total</span>
                <span className="tabular-nums">{peso(total)}</span>
              </div>
            </div>

            <button
              disabled={!cart.length || btStatus === "printing"}
              onClick={checkout}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-4 text-sm font-bold text-primary-foreground disabled:opacity-40"
            >
              {isBluetoothSupported() ? (
                <>
                  <Bluetooth className="h-4 w-4" />
                  {btStatus === "printing" ? "Printing..." : `Charge & Print ${peso(total)}`}
                </>
              ) : (
                <>
                  <Printer className="h-4 w-4" />
                  Charge & Show Receipt
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Daily summary per item modal */}
      {summaryOpen && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[radial-gradient(ellipse_at_top,#fff0c9_0%,#fff8eb_34%,#f1f6ee_100%)] p-4">
          <div className="mx-auto max-w-6xl pb-8">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-emerald-700">Orenzo Cheese · Sales Analytics</p>
                <h2 className="text-xl font-black tracking-tight text-emerald-950 uppercase sm:text-2xl">Daily Summary Per Item</h2>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSummaryOpen(false);
                    setNewName("Kesomelt 500g");
                    setNewProductCategory("Cheese");
                    setNewQuantity("");
                    setNewPrice("");
                    setNewTiktokPrice("");
                    setNewShopeePrice("");
                    setNewLazadaPrice("");
                    setAddOpen(true);
                  }}
                  className="flex h-11 items-center gap-2 rounded-full bg-gradient-to-r from-emerald-800 to-emerald-950 px-4 text-xs font-extrabold text-amber-50 shadow-md transition hover:brightness-110"
                >
                  <Plus className="h-4 w-4" />
                  ADD PRODUCT
                </button>
                <button
                  onClick={() => setSummaryOpen(false)}
                  aria-label="Close"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {dailySummary.length ? (
              <>
                {dailySummary.map((day) => (
                  <section key={day.day} className="mb-5">
                    <div className="sticky top-0 z-10 mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-300/20 bg-[linear-gradient(110deg,#064e3b,#022c22)] px-3 py-3 text-white shadow-lg">
                      <div className="flex min-w-0 items-center gap-2">
                        <Calendar className="h-4 w-4 shrink-0 text-destructive" />
                        <p className="min-w-0 text-sm font-bold">
                          {day.day} — {day.total} total
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadDaySummaryCsv(day)}
                        className="flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200/40 bg-amber-300 px-3 py-2 text-[11px] font-extrabold text-emerald-950 shadow-sm transition hover:bg-amber-200"
                        aria-label={`Download CSV for ${day.day}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                        EXCEL
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {day.items.map(([name, qty]) => {
                        const isKesoMelt = name.trim().toLowerCase().replace(/[^a-z0-9]/g, "") === "kesomelt500g";
                        const openKesoMeltStock = () => {
                          const normalizedName = "kesomelt500g";
                          const existingProduct = products.find((product) => product.name.trim().toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedName);
                          if (existingProduct) {
                            setStockAddProduct(existingProduct);
                          } else {
                            const recordedPrice = history
                              .flatMap((entry) => entry.items)
                              .filter((item) => item.name.trim().toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedName)
                              .slice(-1)[0]?.price ?? 0;
                            const createdProduct: Product = {
                              id: newId(),
                              name: "Keso Melt 500g",
                              price: Math.max(0, Number(recordedPrice) || 0),
                              stock: 0,
                              category: "Cheese",
                              emoji: "🧀",
                            };
                            setProducts((current) => [...current, createdProduct]);
                            setStockAddProduct(createdProduct);
                          }
                          setStockAddQuantity("");
                        };
                        return (
                          <div
                            key={name}
                            role={isKesoMelt ? "button" : undefined}
                            tabIndex={isKesoMelt ? 0 : undefined}
                            onClick={isKesoMelt ? openKesoMeltStock : undefined}
                            onKeyDown={isKesoMelt ? (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openKesoMeltStock(); } } : undefined}
                            className={`flex min-h-[100px] min-w-0 flex-col items-center justify-between gap-2 rounded-2xl border border-emerald-900/10 bg-gradient-to-b from-white via-white to-[#f6f7ec] px-2 py-3 text-center shadow-[0_5px_16px_rgba(6,78,59,0.07)] transition hover:-translate-y-0.5 hover:border-amber-300 ${isKesoMelt ? "cursor-pointer ring-2 ring-amber-300/70" : ""}`}
                          >
                            <p className="w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] text-[10px] font-semibold leading-snug text-emerald-950 sm:text-xs">
                              {name}
                              {isKesoMelt && <span className="mt-1 block text-[9px] font-bold uppercase tracking-wide text-emerald-700">Tap to record sale</span>}
                            </p>
                            <p className="text-2xl font-black tabular-nums text-emerald-950">{qty}</p>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
                <button
                  onClick={downloadSummaryCsv}
                  className="mt-1 w-full rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground"
                >
                  ⬇️ DOWNLOAD ALL DAYS EXCEL
                </button>
                <div className="h-20" />
              </>
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No printed items yet.
              </p>
            )}
          </div>
        </div>
      )}

      {stockAddProduct && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-emerald-950/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-amber-300/40 bg-[linear-gradient(180deg,#fffaf0_0%,#f1f7ef_100%)] p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-emerald-700">Sales Entry</p>
                <h3 className="mt-1 text-lg font-black text-emerald-950">Add Keso Melt Sale</h3>
                <p className="mt-1 text-sm font-semibold text-emerald-900">{stockAddProduct.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">Unit price: {peso(Number(stockAddProduct.price) || 0)}</p>
              </div>
              <button type="button" onClick={() => setStockAddProduct(null)} aria-label="Close" className="rounded-full bg-emerald-100 p-2 text-emerald-950"><X className="h-4 w-4" /></button>
            </div>
            <label className="mb-2 block text-xs font-bold text-emerald-900">Quantity sold</label>
            <input autoFocus inputMode="numeric" pattern="[0-9]*" value={stockAddQuantity} onChange={(event) => setStockAddQuantity(event.target.value.replace(/[^0-9]/g, ""))} placeholder="Enter quantity sold" className="mb-4 w-full rounded-xl border border-emerald-900/15 bg-white px-4 py-3 text-lg font-bold outline-none focus:border-emerald-600" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setStockAddProduct(null)} className="flex-1 rounded-xl bg-secondary py-3 text-sm font-bold text-secondary-foreground">Cancel</button>
              <button type="button" onClick={confirmStockAdd} disabled={!stockAddQuantity || Number(stockAddQuantity) <= 0} className="flex-1 rounded-xl bg-gradient-to-r from-emerald-800 to-emerald-950 py-3 text-sm font-extrabold text-amber-50 disabled:opacity-40">Record Sale</button>
            </div>
          </div>
        </div>
      )}

      {/* Total sales by day modal */}
      {salesOpen && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[radial-gradient(ellipse_at_top,#fff0c9_0%,#fff8eb_34%,#f1f6ee_100%)] p-4">
          <div className="mx-auto max-w-5xl pb-8">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-emerald-700">Orenzo Cheese · Sales Analytics</p>
                <h2 className="text-xl font-black tracking-tight text-emerald-950 uppercase sm:text-2xl">Total Sales Per Day</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Tap a date to view its product names, quantities, unit prices, and item totals</p>
              </div>
              <button
                onClick={() => { setSalesOpen(false); setSelectedSalesDay(null); }}
                aria-label="Close"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {dailySales.length ? (
              <>
                <div className="mb-4 flex items-center justify-between rounded-2xl border border-emerald-900/10 bg-white/90 px-4 py-3 shadow-sm">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-900">All recorded sales days</span>
                  <span className="text-xs font-semibold text-muted-foreground">{dailySales.length} days</span>
                </div>
                {dailySales.map((day) => {
                  const expanded = selectedSalesDay === day.day;
                  return (
                    <section key={day.day} className="mb-3 overflow-hidden rounded-[1.35rem] border border-emerald-900/10 bg-white/95 shadow-[0_8px_24px_rgba(6,78,59,0.07)]">
                      <button
                        type="button"
                        onClick={() => setSelectedSalesDay(expanded ? null : day.day)}
                        aria-expanded={expanded}
                        className="flex w-full items-center justify-between gap-3 bg-[linear-gradient(110deg,#064e3b,#022c22)] px-4 py-4 text-left text-white transition hover:brightness-110"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Calendar className="h-5 w-5 shrink-0 text-amber-300" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold">{day.day}</p>
                            <p className="text-[10px] opacity-75">{day.receipts} recorded receipts · {day.items.length} products</p>
                            <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-amber-200">{expanded ? "Hide product details" : "Tap to view product details"}</p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <div className="text-right">
                            <p className="text-[10px] font-bold tracking-wider opacity-75">TOTAL SALES</p>
                            <p className="text-lg font-black tabular-nums">{peso(day.total)}</p>
                          </div>
                          <span className="text-xl font-bold text-amber-200">{expanded ? "−" : "+"}</span>
                        </div>
                      </button>

                      {expanded && (
                        <div className="space-y-2 bg-gradient-to-b from-[#f3f8f0] to-[#fffaf0] p-4">
                          {day.items.map((item, index) => (
                            <div key={`${item.name}-${item.price}-${index}`} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-emerald-900/5 bg-white px-3 py-3 shadow-[0_3px_10px_rgba(6,78,59,0.04)]">
                              <div className="min-w-0 flex-1">
                                <p className="break-words text-sm font-semibold text-foreground">{item.name}</p>
                                <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                                  {item.qty} × {peso(item.price)}
                                </p>
                              </div>
                              <p className="shrink-0 text-sm font-bold tabular-nums">{peso(item.amount)}</p>
                            </div>
                          ))}

                          <div className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
                            <div className="flex justify-between text-muted-foreground">
                              <span>Gross item sales</span>
                              <span className="tabular-nums">{peso(day.gross)}</span>
                            </div>
                            <div className="flex justify-between text-muted-foreground">
                              <span>Recorded discounts</span>
                              <span className="tabular-nums">−{peso(day.discount)}</span>
                            </div>
                            <div className="flex justify-between border-t border-border pt-2 font-extrabold text-foreground">
                              <span>Net total sales</span>
                              <span className="tabular-nums text-primary">{peso(day.total)}</span>
                            </div>
                            {day.legacyReceipts > 0 && (
                              <p className="pt-1 text-[10px] leading-relaxed text-muted-foreground">
                                {day.legacyReceipts} older receipt(s) do not contain saved discount details. Their totals are calculated from item price × quantity before discounts.
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </section>
                  );
                })}
                <button
                  onClick={downloadSalesCsv}
                  className="mb-5 w-full rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground"
                >
                  ⬇️ DOWNLOAD SALES CSV
                </button>
                <div className="h-16" />
              </>
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No sales recorded yet.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Instant prints per day modal */}
      {instantOpen && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[radial-gradient(ellipse_at_top,#fff0c9_0%,#fff8eb_34%,#f1f6ee_100%)] p-4">
          <div className="mx-auto max-w-2xl pb-8">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-emerald-950 uppercase">
                <Zap className="h-5 w-5 text-primary" />
                Instant
              </h2>
              <button
                onClick={() => setInstantOpen(false)}
                aria-label="Close"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {instantCurrent ? (
              <>
                <div className="mb-5 flex items-center justify-between gap-1 rounded-2xl border border-amber-300/20 bg-[linear-gradient(110deg,#064e3b,#022c22)] px-4 py-3 text-white shadow-lg">
                  <button
                    onClick={() =>
                      setInstantDay(
                        instantSummary[
                          Math.min(instantSummary.indexOf(instantCurrent) + 1, instantSummary.length - 1)
                        ]?.day ?? null,
                      )
                    }
                    disabled={instantSummary.indexOf(instantCurrent) >= instantSummary.length - 1}
                    aria-label="Previous day"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-background/15 disabled:opacity-30"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <p className="flex min-w-0 items-center gap-2 text-sm font-bold">
                    <Calendar className="h-4 w-4 shrink-0 text-destructive" />
                    <span className="truncate">
                      {instantCurrent.day} — {instantCurrent.total} total
                    </span>
                  </p>
                  <button
                    onClick={() =>
                      setInstantDay(
                        instantSummary[Math.max(instantSummary.indexOf(instantCurrent) - 1, 0)]?.day ??
                          null,
                      )
                    }
                    disabled={instantSummary.indexOf(instantCurrent) <= 0}
                    aria-label="Next day"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-background/15 disabled:opacity-30"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="mb-5 rounded-[1.6rem] border border-amber-300/30 bg-[linear-gradient(120deg,#064e3b_0%,#065f46_55%,#022c22_100%)] px-5 py-8 text-center text-white shadow-[0_16px_38px_rgba(6,78,59,0.2)]">
                  <p className="text-6xl font-extrabold tabular-nums">{instantCurrent.total}</p>
                  <p className="mt-2 text-xs font-bold uppercase tracking-wider opacity-80">Instant printed</p>
                  <p className="mt-1 text-xs opacity-80">{instantCurrent.items.length} product names · {instantCurrent.items.reduce((sum, item) => sum + item.qty, 0)} total units</p>
                </div>
                <section className="overflow-hidden rounded-[1.4rem] border border-emerald-900/10 bg-white/95 shadow-[0_8px_24px_rgba(6,78,59,0.07)]">
                  <div className="flex items-center justify-between border-b border-emerald-900/10 bg-gradient-to-r from-[#e7f3e7] via-white to-[#fff4d9] px-4 py-3.5">
                    <h3 className="text-sm font-extrabold text-emerald-950">Products in Instant</h3>
                    <span className="text-xs font-semibold text-muted-foreground">{instantCurrent.items.length} products</span>
                  </div>
                  {instantCurrent.items.length ? (
                    <div className="divide-y divide-emerald-900/10">
                      {instantCurrent.items.map((item) => (
                        <div key={item.name} className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-emerald-50/70">
                          <span className="min-w-0 break-words text-sm font-semibold leading-snug text-emerald-950">{item.name}</span>
                          <span className="shrink-0 rounded-full border border-emerald-200 bg-gradient-to-r from-emerald-100 to-amber-50 px-3 py-1.5 text-xs font-black tabular-nums text-emerald-950 shadow-sm">×{item.qty}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">No products recorded for this date.</p>
                  )}
                </section>
              </>
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No instant prints yet.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Print history modal */}
      {historyOpen && !receipt && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end bg-foreground/40">
          <div className="max-h-[88vh] overflow-y-auto rounded-t-3xl bg-background p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-black tracking-tight text-emerald-950">Print History</h2>
              <button
                onClick={() => setShowTotals((s) => !s)}
                aria-pressed={showTotals}
                className={`rounded-xl px-3 py-2 text-xs font-bold ${
                  showTotals
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-secondary-foreground"
                }`}
              >
                Total Items
              </button>
              <button
                onClick={() => setHistoryOpen(false)}
                className="rounded-full bg-secondary p-2 text-secondary-foreground"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-3 flex items-center gap-2 rounded-2xl border border-emerald-900/10 bg-white/90 px-4 py-3 text-sm shadow-sm">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Search by name, MOP, or product..."
                className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
              />
              {historyQuery && (
                <button
                  onClick={() => setHistoryQuery("")}
                  aria-label="Clear search"
                  className="rounded-full p-1 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <p className="mb-3 px-1 text-center text-[11px] text-muted-foreground">
              Prints older than {HISTORY_RETENTION_DAYS} days are removed automatically.
            </p>

            {!history.length && (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No printed receipts yet.
              </p>
            )}

            {filteredHistory.length > historyLimit && (
              <p className="mb-2 px-1 text-xs text-muted-foreground">
                Showing latest {historyLimit} of {filteredHistory.length} ·{" "}
                <button
                  type="button"
                  className="font-semibold text-primary underline"
                  onClick={() => setHistoryLimit((n) => n + 100)}
                >
                  Show more
                </button>
              </p>
            )}
            {groupedHistory.map(([day, entries]) => (
              <div key={day} className="mb-4">
                <div className="mb-2 flex items-center justify-between px-1">
                  <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    {day}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {entries.length} receipt{entries.length > 1 ? "s" : ""}
                  </p>
                </div>
                <div className="space-y-2">
                  {entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-2xl border border-emerald-900/10 bg-white/95 p-3 shadow-[0_5px_16px_rgba(6,78,59,0.06)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {entry.customerName}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {timeLabel(entry.printedAt)} · MOP: {entry.mop}
                          </p>
                          <p className="mt-1 text-xs font-semibold text-emerald-800">Prepared by: {entry.preparedBy || "Not recorded (old print)"}</p>
                        </div>
                        <button
                          onClick={() => {
                            setHistoryOpen(false);
                            setReceipt({
                              storeName: "Orenzo Cheese",
                              customerName: entry.customerName,
                              mop: entry.mop,
                              items: entry.items,
                            });
                          }}
                          className="flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-extrabold text-emerald-950 shadow-sm transition hover:bg-emerald-100"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Reprint
                        </button>
                        <button
                          onClick={() =>
                            setHistory((h) => h.filter((e) => e.id !== entry.id))
                          }
                          aria-label="Delete record"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-900/10 bg-emerald-50 text-emerald-800 transition hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <ul className="mt-2 space-y-0.5 border-t border-border pt-2">
                        {entry.items.map((item, idx) => (
                          <li
                            key={`${item.id}-${idx}`}
                            className="flex justify-between text-xs text-muted-foreground"
                          >
                            <span className="truncate">
                              {item.qty} × {item.name}
                            </span>
                            <span className="tabular-nums">{peso(item.price)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {showTotals && (
              <div className="mb-4 rounded-2xl border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    All Printed Items
                  </p>
                  <p className="text-xs font-bold text-primary tabular-nums">
                    {grandTotals.totalQty} item{grandTotals.totalQty === 1 ? "" : "s"} ·{" "}
                    {grandTotals.receipts} receipt{grandTotals.receipts === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="mt-2 border-t border-dashed border-border pt-2">
                  {grandTotals.items.length ? (
                    <ul className="space-y-1">
                      {grandTotals.items.map(([name, qty]) => (
                        <li
                          key={name}
                          className="flex items-center justify-between text-sm"
                        >
                          <span className="min-w-0 truncate pr-2">{name}</span>
                          <span className="font-bold tabular-nums">× {qty}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">No items yet.</p>
                  )}
                </div>
              </div>
            )}

            {dayTotals.map(([day, items, totalQty]) => (
              <div
                key={`totals-${day}`}
                className="mb-4 rounded-2xl border border-border bg-card p-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    {day}
                  </p>
                  <p className="text-xs font-bold text-primary tabular-nums">
                    {totalQty} item{totalQty === 1 ? "" : "s"} printed
                  </p>
                </div>
                <ul className="mt-2 space-y-0.5 border-t border-dashed border-border pt-2">
                  {items.map(([name, qty]) => (
                    <li
                      key={name}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="min-w-0 truncate pr-2">{name}</span>
                      <span className="font-semibold tabular-nums">× {qty}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
      {addOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-emerald-950/45 p-3 backdrop-blur-[3px]">
          <div className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-[2rem] border border-amber-300/30 bg-[linear-gradient(180deg,#fffaf0_0%,#f1f7ef_100%)] p-5 shadow-[0_20px_60px_rgba(2,44,34,0.24)]">
            <div className="mb-4 flex items-center justify-between">
              <div><p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-emerald-700">Orenzo Cheese · Product Setup</p><h2 className="text-xl font-black tracking-tight text-emerald-950">Add Product</h2></div>
              <button
                onClick={() => setAddOpen(false)}
                className="rounded-full border border-emerald-900/10 bg-emerald-100 p-2 text-emerald-950"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-emerald-800/25 bg-white/80 px-4 py-3 shadow-sm">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) setNewImage(await readImageFile(file));
                  }}
                />
                {newImage ? (
                  <img src={newImage} alt="" className="h-10 w-10 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                    <ImagePlus className="h-5 w-5" />
                  </span>
                )}
                <span className="text-muted-foreground">
                  {newImage ? "Change image" : "Add image (optional)"}
                </span>
              </label>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Product name"
                className="w-full rounded-2xl border border-emerald-900/15 bg-white/85 px-4 py-3 shadow-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10 outline-none placeholder:text-muted-foreground"
              />
              <input
                value={newQuantity}
                onChange={(e) => setNewQuantity(e.target.value)}
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="Quantity"
                className="w-full rounded-2xl border border-emerald-900/15 bg-white/85 px-4 py-3 shadow-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10 outline-none placeholder:text-muted-foreground"
              />
              <select
                value={newProductCategory}
                onChange={(e) => setNewProductCategory(e.target.value)}
                aria-label="Product category"
                className="w-full rounded-2xl border border-emerald-900/15 bg-white/85 px-4 py-3 shadow-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10 outline-none"
              >
                {PRODUCT_CATEGORIES.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
              <div className="rounded-2xl border border-emerald-900/10 bg-white/75 p-4 shadow-sm">
                <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-foreground">Product name style</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setNameBold(!nameBold)} className={`rounded-lg border px-3 py-2 text-sm ${nameBold ? "border-primary bg-primary/10 font-extrabold" : "border-border"}`}>B · Bold {nameBold ? "On" : "Off"}</button>
                  <select aria-label="Product name size" value={nameSize} onChange={e => setNameSize(e.target.value)} className="rounded-xl border border-emerald-900/15 bg-[#fffaf0] px-3 py-3 text-sm"><option value="sm">Small</option><option value="base">Medium</option><option value="lg">Large</option></select>
                  <select aria-label="Product name highlight" value={nameHighlight} onChange={e => setNameHighlight(e.target.value)} className="col-span-2 rounded-xl border border-emerald-900/15 bg-[#fffaf0] px-3 py-3 text-sm"><option value="none">No highlight</option><option value="yellow">Yellow highlight</option><option value="blue">Blue highlight</option><option value="green">Green highlight</option></select>
                </div>
                <p className="mb-2 mt-4 text-xs font-extrabold uppercase tracking-wide text-foreground">Price style</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setPriceBold(!priceBold)} className={`rounded-lg border px-3 py-2 text-sm ${priceBold ? "border-primary bg-primary/10 font-extrabold" : "border-border"}`}>B · Bold {priceBold ? "On" : "Off"}</button>
                  <select aria-label="Price size" value={priceSize} onChange={e => setPriceSize(e.target.value)} className="rounded-xl border border-emerald-900/15 bg-[#fffaf0] px-3 py-3 text-sm"><option value="sm">Small</option><option value="base">Medium</option><option value="lg">Large</option></select>
                  <select aria-label="Price highlight" value={priceHighlight} onChange={e => setPriceHighlight(e.target.value)} className="col-span-2 rounded-xl border border-emerald-900/15 bg-[#fffaf0] px-3 py-3 text-sm"><option value="none">No highlight</option><option value="yellow">Yellow highlight</option><option value="blue">Blue highlight</option><option value="green">Green highlight</option></select>
                </div>
              </div>
              <div className="rounded-2xl border border-emerald-900/10 bg-white/75 p-4 shadow-sm">
                <p className="mb-2 text-xs font-extrabold uppercase tracking-wide">Base / Default Price</p>
                <input
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value.replace(/[^0-9.]/g, ""))}
                  inputMode="decimal"
                  placeholder="Base price"
                  aria-label="Base price"
                  className="mb-3 w-full rounded-lg border border-border bg-background px-3 py-2.5 outline-none placeholder:text-muted-foreground"
                />
                <p className="mb-2 text-xs font-extrabold uppercase tracking-wide">Marketplace Prices</p>
                <div className="grid grid-cols-1 gap-2">
                  <input value={newTiktokPrice} onChange={(e) => setNewTiktokPrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="TikTok price (optional)" aria-label="TikTok price" className="w-full rounded-lg border border-border bg-background px-3 py-2.5 outline-none placeholder:text-muted-foreground" />
                  <input value={newShopeePrice} onChange={(e) => setNewShopeePrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Shopee price (optional)" aria-label="Shopee price" className="w-full rounded-lg border border-border bg-background px-3 py-2.5 outline-none placeholder:text-muted-foreground" />
                  <input value={newLazadaPrice} onChange={(e) => setNewLazadaPrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Lazada price (optional)" aria-label="Lazada price" className="w-full rounded-lg border border-border bg-background px-3 py-2.5 outline-none placeholder:text-muted-foreground" />
                  <input value={newInstantPrice} onChange={(e) => setNewInstantPrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Instant price (optional)" aria-label="Instant price" className="w-full rounded-lg border border-border bg-background px-3 py-2.5 outline-none placeholder:text-muted-foreground" />
                </div>
                <p className="mt-2 text-[10px] text-muted-foreground">A blank marketplace price uses the Base / Default Price.</p>
              </div>
              <button
                onClick={addProduct}
                disabled={!newName.trim()}
                className="w-full rounded-2xl bg-gradient-to-r from-emerald-800 via-emerald-700 to-emerald-900 py-4 text-sm font-extrabold text-amber-50 shadow-[0_8px_20px_rgba(6,78,59,0.18)] transition hover:brightness-105 disabled:opacity-40"
              >
                Save Product
              </button>
            </div>
          </div>
        </div>
      )}

      {nameEditProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4">
          <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-3xl bg-background p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold">Edit Product</h2>
                <p className="mt-1 truncate text-xs text-muted-foreground">Update product name and category</p>
              </div>
              <button
                onClick={() => {
                  setNameEditProduct(null);
                  setNameDraft("");
                  setNameCategoryDraft("Cheese");
                }}
                className="shrink-0 rounded-full bg-secondary p-2 text-secondary-foreground"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mb-2 block text-xs font-semibold text-muted-foreground">Product name</label>
            <input
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveProductName();
              }}
              maxLength={120}
              placeholder="Enter product name"
              className="mb-4 w-full rounded-xl border border-border bg-card px-3 py-3 text-sm outline-none"
            />
            <label className="mb-2 block text-xs font-semibold text-muted-foreground">Product category</label>
            <select
              value={nameCategoryDraft}
              onChange={(e) => setNameCategoryDraft(e.target.value)}
              className="mb-4 w-full rounded-xl border border-border bg-card px-3 py-3 text-sm outline-none"
            >
              {PRODUCT_CATEGORIES.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            <div className="mb-4 rounded-xl border border-border bg-card p-3">
              <p className="mb-2 text-xs font-extrabold uppercase tracking-wide">Base / Default Price</p>
              <input
                value={editBasePrice}
                onChange={(e) => setEditBasePrice(e.target.value.replace(/[^0-9.]/g, ""))}
                inputMode="decimal"
                aria-label="Base price"
                placeholder="Base price"
                className="mb-3 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none"
              />
              <p className="mb-2 text-xs font-extrabold uppercase tracking-wide">Marketplace Prices</p>
              <div className="grid grid-cols-1 gap-2">
                <input value={editTiktokPrice} onChange={(e) => setEditTiktokPrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" aria-label="TikTok price" placeholder="TikTok price (optional)" className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none" />
                <input value={editShopeePrice} onChange={(e) => setEditShopeePrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" aria-label="Shopee price" placeholder="Shopee price (optional)" className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none" />
                <input value={editLazadaPrice} onChange={(e) => setEditLazadaPrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" aria-label="Lazada price" placeholder="Lazada price (optional)" className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none" />
                <input value={editInstantPrice} onChange={(e) => setEditInstantPrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" aria-label="Instant price" placeholder="Instant price (optional)" className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none" />
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">A blank marketplace price uses the Base / Default Price.</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setNameEditProduct(null);
                  setNameDraft("");
                  setNameCategoryDraft("Cheese");
                }}
                className="flex-1 rounded-xl bg-secondary py-3 text-sm font-bold text-secondary-foreground"
              >
                Cancel
              </button>
              <button
                onClick={saveProductName}
                disabled={!nameDraft.trim()}
                className="flex-1 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground disabled:opacity-40"
              >
                Save changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete product PIN prompt */}
      {categoryEditProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-background p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold">Change product category</h2>
                <p className="mt-1 truncate text-xs text-muted-foreground">{categoryEditProduct.name}</p>
              </div>
              <button
                onClick={() => setCategoryEditProduct(null)}
                className="shrink-0 rounded-full bg-secondary p-2 text-secondary-foreground"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mb-2 block text-xs font-semibold text-muted-foreground">Select category</label>
            <select
              value={categoryDraft}
              onChange={(e) => setCategoryDraft(e.target.value)}
              className="mb-4 w-full rounded-xl border border-border bg-card px-3 py-3 text-sm outline-none"
            >
              {PRODUCT_CATEGORIES.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            <button
              onClick={saveCategoryEditProduct}
              className="w-full rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground"
            >
              Save category
            </button>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-foreground/40 p-4">
          <div className="w-full max-w-xs rounded-3xl bg-background p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">Delete product?</h2>
              <button
                onClick={() => setDeleteTarget(null)}
                className="rounded-full bg-secondary p-2 text-secondary-foreground"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-sm text-muted-foreground">
              Enter the PIN to delete <span className="font-bold text-foreground">{deleteTarget.name}</span>.
            </p>
            <input
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4));
                setPinError(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") confirmDeleteProduct();
              }}
              inputMode="numeric"
              pattern="[0-9]*"
              type="password"
              placeholder="PIN"
              aria-label="PIN"
              autoFocus
              className="mb-2 w-full rounded-lg border border-border bg-card px-3 py-2.5 text-center text-lg tracking-[0.5em] outline-none placeholder:tracking-normal placeholder:text-muted-foreground"
            />
            {pinError && (
              <p className="mb-2 text-center text-xs font-bold text-destructive">Wrong PIN. Try again.</p>
            )}
            <button
              onClick={confirmDeleteProduct}
              disabled={pinInput.length < 4}
              className="w-full rounded-2xl bg-destructive py-3.5 text-sm font-bold text-destructive-foreground disabled:opacity-40"
            >
              Delete Product
            </button>
          </div>
        </div>
      )}

      {/* Edit product category */}
      {categoryEditTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-emerald-950/45 p-4 backdrop-blur-[3px]">
          <div className="w-full max-w-md rounded-[2rem] border border-amber-300/30 bg-[linear-gradient(180deg,#fffaf0_0%,#f1f7ef_100%)] p-6 shadow-[0_20px_60px_rgba(2,44,34,0.24)]">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black tracking-tight text-emerald-950">Edit Product Category</h2>
                <p className="mt-1 max-w-[250px] truncate text-xs text-muted-foreground">{categoryEditTarget.name}</p>
              </div>
              <button
                onClick={() => setCategoryEditTarget(null)}
                className="rounded-full border border-emerald-900/10 bg-emerald-100 p-2 text-emerald-950"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mb-2 block text-xs font-semibold text-muted-foreground">Category</label>
            <select
              value={categoryEditValue}
              onChange={(e) => setCategoryEditValue(e.target.value)}
              className="mb-5 w-full rounded-2xl border border-emerald-900/15 bg-white/90 px-4 py-3.5 text-sm outline-none shadow-sm focus:border-emerald-600"
            >
              {["Cheese", "Dairy", "Grocery", "Snacks", "Baking Supplies", "Packaging", "Store Supplies", "Frozen", "Others"].map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            <div className="flex gap-2">
              <button
                onClick={() => setCategoryEditTarget(null)}
                className="flex-1 rounded-xl border border-border bg-card py-3 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={saveProductCategory}
                className="flex-1 rounded-2xl bg-gradient-to-r from-emerald-800 to-emerald-700 py-3.5 text-sm font-extrabold text-amber-50 shadow-md"
              >
                Save Category
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Account sheet */}
      {accountOpen && (
        <div
          className="fixed inset-0 z-40 flex flex-col justify-end bg-foreground/40"
          onClick={() => setAccountOpen(false)}
        >
          <div className="rounded-t-3xl bg-background p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold">Account</h2>
              <button
                onClick={() => setAccountOpen(false)}
                className="rounded-full bg-secondary p-2 text-secondary-foreground"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <Link
              to="/"
              className="mb-3 flex w-full items-center justify-between rounded-2xl bg-secondary px-4 py-3 text-sm font-bold text-secondary-foreground"
            >
              Choose another mode
              <ArrowRight className="h-4 w-4" />
            </Link>

            {user ? (
              <div className="space-y-3">
                {syncError && (
                  <p className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {syncError}
                  </p>
                )}
                <div className="rounded-2xl border border-border bg-card p-4 text-sm">
                  <p className="truncate font-semibold">{user.email}</p>
                  <label className="mt-3 block text-xs font-semibold text-muted-foreground">
                    Name
                    <input
                      value={devicePrintName}
                      onChange={(e) => setDevicePrintName(e.target.value)}
                      placeholder="Name for this device"
                      className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground"
                    />
                  </label>
                  <button
                    onClick={saveName}
                    disabled={savingProfile}
                    className="mt-2 w-full rounded-xl bg-secondary py-2.5 text-xs font-bold text-secondary-foreground disabled:opacity-50"
                  >
                    {savingProfile ? "Saving..." : profileSaved ? "Saved ✓" : "Save name"}
                  </button>
                </div>
                <p className="text-center text-xs text-muted-foreground">
                  This name is saved on this device and recorded in Admin Print History.
                </p>
                <button
                  onClick={handleSignOut}
                  className="w-full rounded-2xl bg-destructive py-3.5 text-sm font-bold text-destructive-foreground"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Sign in to keep your products and print history safe on any device. Everything
                  you added on this phone stays saved here.
                </p>
                <Link
                  to="/auth"
                  className="flex w-full items-center justify-center rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground"
                >
                  Sign in / Create account
                </Link>
              </div>
            )}
            <div className="h-2" />
          </div>
        </div>
      )}

      {/* Receipt */}
      {receipt && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-foreground/40 p-4">
          <div className="mx-auto mt-6 max-w-sm rounded-3xl bg-background p-4 shadow-card">
            <div className="mb-4 space-y-3 rounded-2xl border border-border bg-card p-4 print:hidden">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Customer Name</label>
                <input
                  value={receipt.customerName === "—" ? "" : receipt.customerName}
                  onChange={(e) =>
                    setReceipt((r) => (r ? { ...r, customerName: e.target.value.trim() || "—" } : r))
                  }
                  placeholder="Enter customer name"
                  className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">MOP</label>
                <input
                  value={receipt.mop === "—" ? "" : receipt.mop}
                  onChange={(e) =>
                    setReceipt((r) => (r ? { ...r, mop: e.target.value.trim() || "—" } : r))
                  }
                  placeholder="e.g. TikTok, Shopee, Lazada"
                  className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {["TikTok", "Shopee", "Lazada", "Instant"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setReceipt((r) => (r ? { ...r, mop: c } : r))}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        receipt.mop === c
                          ? "border-transparent bg-primary text-primary-foreground"
                          : "border-border bg-secondary text-secondary-foreground"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <Receipt data={receipt} />
            <div className="mt-4 space-y-2 print:hidden">
              {isBluetoothSupported() ? (
                <button
                  onClick={() => printBluetooth(receipt)}
                  disabled={btStatus === "printing"}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
                >
                  <Bluetooth className="h-4 w-4" />
                  {btStatus === "printing" ? "Printing..." : "Print via Bluetooth"}
                </button>
              ) : (
                <p className="rounded-xl bg-secondary px-3 py-2 text-center text-xs text-muted-foreground">
                  iOS does not support Bluetooth printing from the browser. Use "Print / Share" below to AirPrint or save the receipt.
                </p>
              )}
              {btError && <p className="text-center text-xs text-destructive">{btError}</p>}
              <div className="flex gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-card py-3.5 text-sm font-bold"
                >
                  <Printer className="h-4 w-4" /> Print / Share
                </button>
                <button
                  onClick={newSale}
                  className="flex-1 rounded-2xl border border-border bg-card py-3.5 text-sm font-bold"
                >
                  New Sale
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
