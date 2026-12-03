import { isValuableReceipt, receiptTitle, type ReceiptData } from "@/components/pos/Receipt";

// Web Bluetooth ESC/POS printing para sa 58mm/80mm thermal printers.

const SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb", // karaniwang serial service ng thermal printers
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
];

type BtDevice = {
  gatt?: {
    connected: boolean;
    connect: () => Promise<any>;
    disconnect: () => void;
  };
  name?: string;
};

let device: any = null;
let characteristic: any = null;
let connecting: Promise<string> | null = null;

export function isBluetoothSupported() {
  return typeof navigator !== "undefined" && "bluetooth" in navigator;
}

export function connectedPrinterName() {
  return device?.gatt?.connected ? (device.name ?? "Printer") : null;
}

function watchDisconnect(target: any) {
  target?.addEventListener?.("gattserverdisconnected", () => {
    characteristic = null;
  });
}

async function discoverWritable(server: any) {
  characteristic = null;
  const services = await server.getPrimaryServices();
  for (const service of services) {
    const chars = await service.getCharacteristics();
    const writable = chars.find(
      (item: any) => item.properties.write || item.properties.writeWithoutResponse,
    );
    if (writable) {
      characteristic = writable;
      break;
    }
  }
  if (!characteristic) throw new Error("Connected, but no writable printer service was found. Check that this is the correct thermal printer.");
}

async function connectExisting() {
  if (!device?.gatt) throw new Error("No saved printer. Tap Print via Bluetooth and select your printer.");
  if (!device.gatt.connected) {
    const server = await device.gatt.connect();
    await discoverWritable(server);
  } else if (!characteristic) {
    await discoverWritable(device.gatt);
  }
  return device.name ?? "Printer";
}

export async function connectPrinter() {
  if (!isBluetoothSupported()) {
    throw new Error(
      "Bluetooth printing is not supported on this browser. Use Print / Share or a supported desktop browser.",
    );
  }
  if (connecting) return connecting;
  connecting = (async () => {
    const nav = navigator as any;
    if (!device) {
      device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: SERVICES,
      });
      watchDisconnect(device);
    }
    return connectExisting();
  })();
  try {
    return await connecting;
  } finally {
    connecting = null;
  }
}

export function disconnectPrinter() {
  device?.gatt?.disconnect();
  device = null;
  characteristic = null;
}

async function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function writeChunk(chunk: Uint8Array) {
  if (!characteristic) await connectExisting();
  if (characteristic.properties.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
    await characteristic.writeValueWithoutResponse(chunk);
  } else {
    await characteristic.writeValue(chunk);
  }
}

async function write(bytes: Uint8Array) {
  // Conservative BLE payload size improves compatibility with small thermal printers.
  const CHUNK = 20;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const chunk = bytes.slice(i, i + CHUNK);
    try {
      await writeChunk(chunk);
    } catch (firstError) {
      characteristic = null;
      // A printer may drop its GATT link after idle/sleep. Reconnect once and retry this chunk.
      try {
        await delay(350);
        await connectExisting();
        await writeChunk(chunk);
      } catch {
        const message = firstError instanceof Error ? firstError.message : String(firstError);
        throw new Error(
          `Bluetooth printer disconnected while printing. Keep the printer awake and nearby, then reconnect and try again. Details: ${message}`,
        );
      }
    }
    await delay(35);
  }
}

const WIDTH = 32; // characters per line (58mm)

const money = (n: number) =>
  n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Buong bilang lang ang quantity sa print.
const qtyText = (n: number) => String(Math.max(0, Math.round(n)));

function line(left: string, right: string) {
  const space = Math.max(1, WIDTH - left.length - right.length);
  return left + " ".repeat(space) + right + "\n";
}

function center(text: string) {
  const pad = Math.max(0, Math.floor((WIDTH - text.length) / 2));
  return " ".repeat(pad) + text + "\n";
}

function wrap(text: string, width: number) {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(" ")) {
    if ((cur + " " + word).trim().length > width) {
      if (cur) out.push(cur.trim());
      cur = word;
    } else {
      cur += " " + word;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out.length ? out : [""];
}

function appendBytes(target: number[], source: Uint8Array | number[]) {
  for (const b of source) target.push(b);
}

const BOLD_ON = new Uint8Array([0x1b, 0x45, 0x01]);
const BOLD_OFF = new Uint8Array([0x1b, 0x45, 0x00]);

function buildReceiptHeader(data: ReceiptData) {
  const totalItems = data.items.reduce(
    (sum, it) => sum + Math.max(0, Math.round(it.qty)),
    0,
  );

  let t = "";
  t += center(receiptTitle(data).toUpperCase());
  t += "-".repeat(WIDTH) + "\n";
  t += line("Name", data.customerName || "—");
  t += line("MOP", data.mop || "—");
  t += "-".repeat(WIDTH) + "\n";
  t += "QTY ITEM\n";

  if (data.items.length > 4) {
    t += center(
      `${totalItems} ITEM${totalItems > 1 ? "S" : ""} / ${data.items.length} PRODUCT${
        data.items.length > 1 ? "S" : ""
      }`,
    );
  }

  t += "-".repeat(WIDTH) + "\n";
  return t;
}

function buildItemLines(data: ReceiptData, format: "text" | "bytes") {
  if (format === "text") {
    let t = "";
    for (const it of data.items) {
      if (it.price >= 1000) t += center(">> VALUABLE ITEM <<");
      const q = qtyText(it.qty);
      const nameLines = wrap(it.name, WIDTH - 4);
      t += (q + "   ").slice(0, 4) + nameLines[0] + "\n";
      for (const extra of nameLines.slice(1)) t += "    " + extra + "\n";
      t += "-".repeat(WIDTH) + "\n";
    }
    return t;
  }

  const enc = new TextEncoder();
  const bytes: number[] = [];
  data.items.forEach((it, index) => {
    const valuable = it.price >= 1000;
    const highlight = valuable || (data.items.length > 4 && index % 2 === 1);
    const q = qtyText(it.qty);
    const nameLines = wrap(it.name, WIDTH - 4);

    if (highlight) appendBytes(bytes, BOLD_ON);
    if (valuable) appendBytes(bytes, enc.encode(center(">> VALUABLE ITEM <<")));
    appendBytes(bytes, enc.encode((q + "   ").slice(0, 4) + nameLines[0] + "\n"));
    for (const extra of nameLines.slice(1)) {
      appendBytes(bytes, enc.encode("    " + extra + "\n"));
    }
    appendBytes(bytes, enc.encode("-".repeat(WIDTH) + "\n"));
    if (highlight) appendBytes(bytes, BOLD_OFF);
  });
  return new Uint8Array(bytes);
}

function buildReceiptFooter() {
  let t = "";
  t += "-".repeat(WIDTH) + "\n";
  t += center("BALUTIN MO AKO PLEASE");
  t += center("This serves as your receipt.");
  return t;
}

export function buildReceiptText(data: ReceiptData) {
  return buildReceiptHeader(data) + buildItemLines(data, "text") + buildReceiptFooter();
}

export function buildReceiptBytes(data: ReceiptData) {
  const enc = new TextEncoder();
  const bytes: number[] = [];
  const valuable = isValuableReceipt(data);
  if (valuable) appendBytes(bytes, BOLD_ON);
  appendBytes(bytes, enc.encode(buildReceiptHeader(data)));
  if (valuable) appendBytes(bytes, BOLD_OFF);
  appendBytes(bytes, buildItemLines(data, "bytes") as Uint8Array);
  appendBytes(bytes, enc.encode(buildReceiptFooter()));
  return new Uint8Array(bytes);
}

export async function printReceiptViaBluetooth(data: ReceiptData) {
  if (!characteristic) await connectPrinter();
  const body = buildReceiptBytes(data);
  const init = new Uint8Array([0x1b, 0x40, 0x1b, 0x61, 0x00]); // reset + left align
  const feedCut = new Uint8Array([0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00]);
  const payload = new Uint8Array(init.length + body.length + feedCut.length);
  payload.set(init, 0);
  payload.set(body, init.length);
  payload.set(feedCut, init.length + body.length);
  await write(payload);
}
