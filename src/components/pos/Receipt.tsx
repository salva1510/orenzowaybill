export type ReceiptLine = {
  id: string;
  name: string;
  price: number;
  qty: number;
};

export type ReceiptData = {
  storeName: string;
  customerName: string;
  mop: string;
  items: ReceiptLine[];
};

export const isValuableReceipt = (data: ReceiptData) =>
  data.items.reduce(
    (total, item) => total + Math.max(0, Number(item.price) || 0) * Math.max(0, Math.round(item.qty)),
    0,
  ) >= 1000;

export const receiptTitle = (data: ReceiptData) =>
  isValuableReceipt(data) ? "VALUABLE ITEMS" : data.storeName;

// Quantity is always printed as a whole number.
const qtyText = (n: number) => String(Math.max(0, Math.round(n)));

const totalQty = (items: ReceiptLine[]) =>
  items.reduce((sum, it) => sum + Math.max(0, Math.round(it.qty)), 0);

export function Receipt({ data }: { data: ReceiptData }) {
  const itemCount = data.items.length;
  const qtySum = totalQty(data.items);
  const hasValuableItems = isValuableReceipt(data);

  return (
    <div
      id="receipt-print"
      className="mx-auto w-full max-w-[320px] bg-card p-4 font-mono text-[11px] leading-[1.45] text-foreground"
    >
      <div className="text-center">
        <p className={`text-sm font-bold tracking-wide uppercase ${hasValuableItems ? "border-2 border-foreground px-2 py-1" : ""}`}>{receiptTitle(data)}</p>
      </div>

      <div className="my-2 border-t border-dashed border-border" />

      <div className="flex justify-between">
        <span>Name</span>
        <span className="text-right">{data.customerName || "—"}</span>
      </div>
      <div className="flex justify-between">
        <span>MOP</span>
        <span>{data.mop || "—"}</span>
      </div>

      <div className="my-2 border-t border-dashed border-border" />

      <div className="flex items-center justify-between font-semibold">
        <span className="w-8">QTY</span>
        <span className="flex-1">ITEM</span>
      </div>

      {itemCount > 4 && (
        <div className="my-1 rounded bg-muted/40 px-1.5 py-0.5 text-center text-[10px] text-muted-foreground">
          {qtySum} item{qtySum > 1 ? "s" : ""} · {itemCount} product{itemCount > 1 ? "s" : ""}
        </div>
      )}

      <div className="my-1 border-t border-dashed border-border" />

      {data.items.map((it, index) => (
        <div
          key={`${it.id}-${index}`}
          className={`mb-1 flex items-start border-b border-dashed border-border px-1 py-0.5 pb-1 ${
            it.price >= 1000 ? "bg-accent font-bold" : index % 2 === 1 ? "bg-muted/40" : ""
          }`}
        >
          <span className="w-8 tabular-nums">{qtyText(it.qty)}</span>
          <span className="flex-1 pr-1">
            {it.name}
            {it.price >= 1000 && (
              <span className="block text-[9px] font-bold">VALUABLE ITEM</span>
            )}
          </span>
        </div>
      ))}

      <div className="my-2 border-t border-dashed border-border" />

      <p className="text-center">BALUTIN MO AKO PLEASE</p>
      <p className="text-center text-muted-foreground">This serves as your official receipt.</p>
    </div>
  );
}
