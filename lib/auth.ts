// Web-crypto HMAC so it works in proxy (edge-like) and route handlers.
export const COOKIE = "dd_auth";
const enc = new TextEncoder();
async function hmac(msg: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(process.env.AUTH_SECRET || "dev-secret"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, "0")).join("");
}
export async function makeToken() { const exp = Date.now() + 30 * 864e5; return `${exp}.${await hmac(String(exp))}`; }
export async function verifyToken(t?: string) {
  if (!t) return false;
  const [exp, sig] = t.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return (await hmac(exp)) === sig;
}
