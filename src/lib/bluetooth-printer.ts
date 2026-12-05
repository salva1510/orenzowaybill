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

let device: BtDevice | null = null;
let characteristic: any = null;

export function isBluetoothSupported() {
  return typeof navigator !== "undefined" && "bluetooth" in navigator;
}

export function connectedPrinterName() {
  return device?.gatt?.connected ? (device.name ?? "Printer") : null;
}

async function discoverWritableCharacteristic() {
  if (!device?.gatt) throw new Error("Piliin muna ang QC-58H o ibang Bluetooth thermal printer sa device list.");
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
  const services = await server.getPrimaryServices();
  characteristic = null;

  // Generic ESC/POS BLE compatibility: use the first writable characteristic,
  // matching the discovery behavior that previously worked with other 58mm printers.
  // Only try known TX UUIDs if the printer exposes no generic writable endpoint.
  for (const service of services) {
    const chars = await service.getCharacteristics();
    const writable = chars.find(
      (c: any) => c.properties.write || c.properties.writeWithoutResponse,
    );
    if (writable) {
      characteristic = writable;
      break;
    }
  }

  if (!characteristic) {
    const preferredTx = [
      "0000ff02-0000-1000-8000-00805f9b34fb",
      "49535343-8841-43f4-a8d4-ecbe34729bb3",
    ];
    for (const service of services) {
      const chars = await service.getCharacteristics();
      const preferred = chars.find(
        (c: any) =>
          preferredTx.includes(String(c.uuid).toLowerCase()) &&
          (c.properties.write || c.properties.writeWithoutResponse),
      );
      if (preferred) {
        characteristic = preferred;
        break;
      }
    }
  }

  if (!characteristic) {
    for (const service of services) {
      const chars = await service.getCharacteristics();
      const writable = chars.find(
        (c: any) => c.properties.write || c.properties.writeWithoutResponse,
      );
      if (writable) {
        characteristic = writable;
        break;
      }
    }
  }

  if (!characteristic) {
    throw new Error("Walang writable Bluetooth print channel ang napiling printer. I-check kung BLE-compatible ito at naka-on.");
  }
  return device.name ?? "Printer";
}

export async function connectPrinter() {
  if (!isBluetoothSupported()) {
    throw new Error(
      "Hindi supported ang Web Bluetooth sa browser na ito. Gumamit ng Chrome sa Android o Chrome/Edge sa Windows, at buksan ang POS gamit ang HTTPS.",
    );
  }
  if (typeof window !== "undefined" && !window.isSecureContext) {
    throw new Error("Kailangan buksan ang Orenzo POS gamit ang secure HTTPS connection para gumana ang Bluetooth.");
  }
  // Reuse the paired printer when possible instead of asking the user to pair every time.
  if (device?.gatt) {
    try {
      await discoverWritableCharacteristic();
      return device.name ?? "Printer";
    } catch {
      characteristic = null;
      device = null;
    }
  }
  const nav = navigator as any;
  device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: SERVICES,
  });
  device.addEventListener?.("gattserverdisconnected", () => {
    characteristic = null;
  });
  await discoverWritableCharacteristic();
  return device.name ?? "Printer";
}

export function disconnectPrinter() {
  device?.gatt?.disconnect();
  device = null;
  characteristic = null;
}

async function write(bytes: Uint8Array) {
  // Small chunks and a longer pause are more reliable on inexpensive thermal printers.
  // Default BLE ATT MTU allows 20 bytes of payload; small chunks avoid GATT length errors.
  const CHUNK = 20;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const chunk = bytes.slice(i, i + CHUNK);
    let attempt = 0;
    while (true) {
      try {
        if (!device?.gatt?.connected || !characteristic) {
          await discoverWritableCharacteristic();
        }
        if (characteristic.properties.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
          await characteristic.writeValueWithoutResponse(chunk);
        } else if (characteristic.writeValueWithResponse) {
          await characteristic.writeValueWithResponse(chunk);
        } else {
          await characteristic.writeValue(chunk);
        }
        break;
      } catch (error) {
        characteristic = null;
        if (attempt++ >= 1 || !device?.gatt) {
          throw new Error("Naputol ang Bluetooth connection habang nagpi-print. I-on ang printer at subukan ulit.");
        }
        // Resume at the failed chunk after reconnecting; do not resend the whole receipt.
        await new Promise((resolve) => setTimeout(resolve, 500));
        await discoverWritableCharacteristic();
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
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
  if (!device || !device.gatt?.connected || !characteristic) {
    if (device?.gatt) {
      await discoverWritableCharacteristic();
    } else {
      await connectPrinter();
    }
  }
  const body = buildReceiptBytes(data);
  const init = new Uint8Array([0x1b, 0x40, 0x1b, 0x61, 0x00]); // reset + left align
  const feedCut = new Uint8Array([0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00]);
  const payload = new Uint8Array(init.length + body.length + feedCut.length);
  payload.set(init, 0);
  payload.set(body, init.length);
  payload.set(feedCut, init.length + body.length);
  await write(payload);
}
