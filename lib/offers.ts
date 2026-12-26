// Load offer helpers: parsing, math, and URL-hash payload encoding (no DB).
export type OfferFields = {
  customerId?: string;
  customerName?: string;
  customerEmail?: string;
  origin: string;
  destination: string;
  deadhead: number;
  miles: number;
  rate: number;
  weight: number;
  commodity: string;
  pickup: string;
  delivery: string;
  trailer: number[];
  notes: string;
  logo?: string;
  theme: "cream" | "white" | "dark";
};
export const blankOffer = (): OfferFields => ({
  origin: "",
  destination: "",
  deadhead: 0,
  miles: 0,
  rate: 0,
  weight: 0,
  commodity: "",
  pickup: "",
  delivery: "",
  trailer: [],
  notes: "",
  theme: "cream",
});
export const TRAILER_LENGTHS = [
  2, 6, 8, 10, 12, 16, 20, 24, 26, 28, 32, 34, 40, 45, 48, 53,
];

const num = (s: string) => Number(s.replace(/[^0-9.]/g, "")) || 0;

/** Parse pasted load text like "Archbold, OH to Irving, TX / PU today / 2,000 lbs / $1,850". */
export function parseLoadText(text: string): Partial<OfferFields> {
  const out: Partial<OfferFields> = {};
  const t = text.replace(/\s+/g, " ").trim();
  const route = t.match(
    /([A-Za-z.' -]+,\s*[A-Z]{2})\s*(?:to|->|→|-|>)\s*([A-Za-z.' -]+,\s*[A-Z]{2})/i,
  );
  if (route) {
    out.origin = route[1].trim().replace(/^.*?(?:\/|;)\s*/, "");
    out.destination = route[2].trim();
  }
  const rate = t.match(/\$\s*([\d,]+(?:\.\d+)?)/);
  if (rate) out.rate = num(rate[1]);
  const w = t.match(/([\d,]+(?:\.\d+)?)\s*(?:lbs?|pounds)\b/i);
  if (w) out.weight = num(w[1]);
  const mi = t.match(/([\d,]+)\s*(?:loaded\s*)?(?:mi|miles)\b/i);
  if (mi) out.miles = num(mi[1]);
  const dh =
    t.match(/([\d,]+)\s*(?:mi|miles)?\s*(?:dh|deadhead)\b/i) ||
    t.match(/(?:dh|deadhead)\s*:?\s*([\d,]+)/i);
  if (dh) out.deadhead = num(dh[1]);
  const pu = t.match(
    /\b(?:PU|pick\s?-?up)\s*:?\s*([^/|;]+?)(?=\s*(?:\/|\||;|$|DEL|drop|deliver))/i,
  );
  if (pu) out.pickup = pu[1].trim();
  const del = t.match(
    /\b(?:DEL|delivery|drop)\s*:?\s*([^/|;]+?)(?=\s*(?:\/|\||;|$))/i,
  );
  if (del) out.delivery = del[1].trim();
  const com = t.match(/(?:commodity|cargo)\s*:?\s*([^/|;]+)/i);
  if (com) out.commodity = com[1].trim();
  const tl = t.match(/\b(\d{2})\s*(?:'|ft|foot)\b/i);
  if (tl) out.trailer = [Number(tl[1])];
  return out;
}

export const rpmLoaded = (o: Pick<OfferFields, "rate" | "miles">) =>
  o.miles > 0 ? o.rate / o.miles : 0;
export const rpmAllIn = (
  o: Pick<OfferFields, "rate" | "miles" | "deadhead">,
) => (o.miles + o.deadhead > 0 ? o.rate / (o.miles + o.deadhead) : 0);
export const commissionAmt = (o: Pick<OfferFields, "rate">, pct: number) =>
  (o.rate * pct) / 100;
export const money = (n: number) =>
  `$${n.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })}`;

// ---- payload encoding ----
const b64url = (b: Uint8Array) => {
  let s = "";
  b.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64url = (s: string) => {
  const p = s.replace(/-/g, "+").replace(/_/g, "/");
  const b = atob(p + "=".repeat((4 - (p.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
async function pipe(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
) {
  const w = stream.writable.getWriter();
  w.write(bytes as unknown as BufferSource);
  w.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}
/** URL-safe base64 of JSON; "z." prefix when gzip-compressed, "p." when plain. */
export async function encodePayload(obj: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream !== "undefined") {
    try {
      return "z." + b64url(await pipe(bytes, new CompressionStream("gzip")));
    } catch {
      /* fall through */
    }
  }
  return "p." + b64url(bytes);
}
export async function decodePayload<T = unknown>(hash: string): Promise<T | null> {
  try {
    const h = hash.replace(/^#/, "");
    if (!h) return null;
    const kind = h.slice(0, 2);
    const body = h.slice(2);
    let bytes = unb64url(body);
    if (kind === "z.")
      bytes = await pipe(bytes, new DecompressionStream("gzip"));
    else if (kind !== "p.") bytes = unb64url(h);
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}
export const offerLink = async (path: "offer" | "sign", payload: unknown) =>
  `${location.origin}/${path}#${await encodePayload(payload)}`;
