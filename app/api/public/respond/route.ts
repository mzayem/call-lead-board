import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { mailConfigured, sendMail, esc, isEmail } from "@/lib/mail";

export const dynamic = "force-dynamic";

const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now(), win = (hits.get(ip) ?? []).filter(t => now - t < 10 * 60 * 1000);
  win.push(now); hits.set(ip, win);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < 600000)) hits.delete(k);
  return win.length > 10;
}
const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export const POST = handle(async (req: NextRequest) => {
  const raw = await req.text();
  if (raw.length > 100_000) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  let b: Record<string, unknown>;
  try { b = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const notify = process.env.NOTIFY_EMAIL;
  if (!notify || !mailConfigured()) return NextResponse.json({ error: "Notifications are not configured" }, { status: 503 });
  const kind = b.kind;
  const lines: string[] = [];
  let subject = "", replyTo: string | undefined;

  if (kind === "offer" || kind === "question") {
    const action = kind === "question" ? "Question" : (["book", "pass", "question"].includes(s(b.action, 10).toLowerCase()) ? s(b.action, 10).toLowerCase() : "");
    if (!action) return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    const carrier = s(b.carrier, 200), load = (b.load && typeof b.load === "object" ? b.load : {}) as Record<string, unknown>;
    const label = action === "book" ? "BOOK" : action === "pass" ? "PASS" : "QUESTION";
    subject = `Load offer: ${label}${carrier ? " - " + carrier : ""}`.slice(0, 200);
    lines.push(`Response: ${label}`, `Carrier: ${carrier || "(unknown)"}`);
    const summary = s(b.summary, 1000);
    if (summary) lines.push(`Load: ${summary}`);
    for (const [k, v] of Object.entries(load).slice(0, 20)) if (typeof v === "string" || typeof v === "number") lines.push(`${s(k, 40)}: ${s(String(v), 200)}`);
    const msg = s(b.message, 3000); if (msg) lines.push("", "Message:", msg);
    const contact = s(b.contact, 200); if (contact) { lines.push(`Contact: ${contact}`); if (isEmail(contact)) replyTo = contact; }
  } else if (kind === "agreement") {
    const name = s(b.name, 150), text = s(b.text, 50000), carrier = s(b.carrier, 200);
    if (!name || !text || b.agreed !== true) return NextResponse.json({ error: "Name, agreement text and consent are required" }, { status: 400 });
    const signedAt = new Date().toISOString();
    subject = `Signed agreement: ${carrier || name}`.slice(0, 200);
    lines.push("SIGNED AGREEMENT", `Carrier: ${carrier || "(unknown)"}`, `Typed name: ${name}`, `Signed at: ${signedAt}`, `IP: ${ip}`, "", "-----", text);
  } else return NextResponse.json({ error: "Invalid kind" }, { status: 400 });

  const text = lines.join("\n");
  await sendMail({ to: notify, subject, text, html: `<pre style="font-family:inherit;white-space:pre-wrap">${esc(text)}</pre>`, replyTo });
  return NextResponse.json({ ok: true });
});
