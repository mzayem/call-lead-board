"use client";
import * as React from "react";
import { decodePayload, money, rpmLoaded } from "@/lib/offers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { THEMES } from "@/components/sequence/ui";

type P = { origin: string; destination: string; deadhead: number; miles: number; rate: number; weight: number; commodity: string; pickup: string; delivery: string; trailer: number[]; notes: string; logo?: string; theme: keyof typeof THEMES; carrier: string; dispatcher: string; company: string };

export default function OfferPage() {
  const [p, setP] = React.useState<P | null | undefined>(undefined);
  const [mode, setMode] = React.useState<"" | "question">("");
  const [msg, setMsg] = React.useState(""); const [contact, setContact] = React.useState("");
  const [state, setState] = React.useState<"idle" | "sending" | "done">("idle"); const [err, setErr] = React.useState("");
  React.useEffect(() => { decodePayload<P>(location.hash).then(setP); }, []);
  if (p === undefined) return <main className="p-8">Loading...</main>;
  if (!p) return <main className="p-8">This offer link is invalid or incomplete.</main>;
  const t = THEMES[p.theme] ?? THEMES.cream;
  const respond = async (kind: "offer" | "question", action: "book" | "pass" | "question") => {
    setState("sending"); setErr("");
    try {
      const r = await fetch("/api/public/respond", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        kind, action, carrier: p.carrier, summary: `${p.origin} to ${p.destination}, ${money(p.rate)}`, message: msg, contact,
        load: { origin: p.origin, destination: p.destination, rate: p.rate, miles: p.miles, pickup: p.pickup, delivery: p.delivery, weight: p.weight, commodity: p.commodity } }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Could not send");
      setState("done");
    } catch (e) { setErr((e as Error).message); setState("idle"); }
  };
  const row = (k: string, v: React.ReactNode) => v ? <div className="flex justify-between gap-4 border-b py-1.5" style={{ borderColor: t.border }}><span style={{ color: t.muted }}>{k}</span><span className="text-right font-medium">{v}</span></div> : null;
  const btn = (bg: string, fg: string) => ({ background: bg, color: fg, border: `1px solid ${t.border}` });
  return (
    <main className="min-h-screen p-4" style={{ background: t.bg, color: t.fg }}>
      <div className="mx-auto max-w-md rounded-2xl p-5 shadow" style={{ background: t.card, border: `1px solid ${t.border}` }}>
        {p.logo && <img src={p.logo} alt="Logo" className="mb-3 h-10" />}
        <div className="text-xs uppercase" style={{ color: t.muted }}>Load offer{p.carrier ? ` for ${p.carrier}` : ""}</div>
        <h1 className="my-1 text-xl font-semibold">{p.origin} to {p.destination}</h1>
        <div className="mb-3 text-2xl font-bold" style={{ color: t.accent }}>{money(p.rate)} <span className="text-sm font-normal" style={{ color: t.muted }}>{p.miles ? `$${rpmLoaded(p).toFixed(2)}/mi` : ""}</span></div>
        {row("Pickup", p.pickup)}{row("Delivery", p.delivery)}{row("Loaded miles", p.miles || "")}{row("Deadhead", p.deadhead ? `${p.deadhead} mi` : "")}
        {row("Weight", p.weight ? `${p.weight.toLocaleString()} lbs` : "")}{row("Commodity", p.commodity)}{row("Trailer", p.trailer?.length ? p.trailer.map(n => `${n}'`).join(", ") : "")}
        {p.notes && <p className="mt-3 text-sm">{p.notes}</p>}
        {state === "done" ? <p className="mt-5 rounded-lg p-3 text-center" style={{ background: t.bg }}>Thank you! {p.dispatcher || "Your dispatcher"} has your response.</p> : (
          <div className="mt-5 space-y-2">
            {mode === "question" ? <>
              <Textarea aria-label="Your question" rows={3} className="rounded-lg" style={{ background: t.bg, color: t.fg, border: `1px solid ${t.border}` }} placeholder="Your question" value={msg} onChange={e => setMsg(e.target.value)} />
              <Input aria-label="Phone or email" className="h-auto rounded-lg p-2" style={{ background: t.bg, color: t.fg, border: `1px solid ${t.border}` }} placeholder="Your phone or email" value={contact} onChange={e => setContact(e.target.value)} />
              <Button disabled={state === "sending" || !msg.trim()} className="h-auto w-full rounded-lg py-2 font-medium hover:opacity-90" style={btn(t.accent, "#fff")} onClick={() => respond("question", "question")}>Send question</Button>
            </> : <div className="grid grid-cols-3 gap-2">
              <Button disabled={state === "sending"} className="h-auto rounded-lg py-2 font-medium hover:opacity-90" style={btn(t.accent, "#fff")} onClick={() => respond("offer", "book")}>Book it</Button>
              <Button disabled={state === "sending"} className="h-auto rounded-lg py-2 hover:opacity-90" style={btn(t.bg, t.fg)} onClick={() => respond("offer", "pass")}>Pass</Button>
              <Button className="h-auto rounded-lg py-2 hover:opacity-90" style={btn(t.bg, t.fg)} onClick={() => setMode("question")}>Ask a question</Button>
            </div>}
            {err && <p role="alert" className="text-sm text-red-500">{err}</p>}
          </div>)}
      </div>
    </main>
  );
}
