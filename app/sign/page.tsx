"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { decodePayload } from "@/lib/offers";

type P = { title: string; text: string; company: string; dispatcher: string; logo?: string; carrier: string };

export default function SignPage() {
  const [p, setP] = React.useState<P | null | undefined>(undefined);
  const [name, setName] = React.useState(""); const [agree, setAgree] = React.useState(false);
  const [state, setState] = React.useState<"idle" | "sending" | "done">("idle"); const [err, setErr] = React.useState("");
  React.useEffect(() => { decodePayload<P>(location.hash).then(setP); }, []);
  if (p === undefined) return <main className="p-8">Loading...</main>;
  if (!p) return <main className="p-8">This agreement link is invalid or incomplete.</main>;
  const sign = async () => {
    setState("sending"); setErr("");
    try {
      const r = await fetch("/api/public/respond", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "agreement", name: name.trim(), text: `${p.title}\n\n${p.text}`, agreed: true, carrier: p.carrier }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Could not submit");
      setState("done");
    } catch (e) { setErr((e as Error).message); setState("idle"); }
  };
  return (
    <main className="min-h-screen bg-neutral-50 p-4 text-neutral-900">
      <div className="mx-auto max-w-2xl rounded-2xl border border-neutral-200 bg-white p-6 shadow">
        {p.logo && <img src={p.logo} alt="Logo" className="mb-3 h-10" />}
        <h1 className="mb-1 text-xl font-semibold">{p.title}</h1>
        <div className="mb-4 text-sm text-neutral-500">{p.company}{p.dispatcher ? ` · ${p.dispatcher}` : ""}</div>
        <pre className="whitespace-pre-wrap font-sans text-sm">{p.text}</pre>
        {state === "done" ? <p className="mt-6 rounded-lg bg-green-50 p-3 text-center text-green-800">Thank you, the signed agreement was sent to {p.dispatcher || "your dispatcher"}.</p> : (
          <div className="mt-6 space-y-3 border-t border-neutral-200 pt-4">
            <label className="block text-sm">Type your full legal name
              <Input className="mt-1 h-auto rounded-lg border-neutral-300 bg-white p-2 text-neutral-900" value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label>
            <label className="flex items-center gap-2 text-sm"><Checkbox className="border-neutral-400 bg-white" checked={agree} onCheckedChange={v => setAgree(!!v)} />I have read and agree to this agreement.</label>
            {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
            <Button disabled={!agree || name.trim().length < 3 || state === "sending"} onClick={sign} className="rounded-lg bg-neutral-900 px-4 text-white hover:bg-neutral-800 disabled:opacity-40">{state === "sending" ? "Signing..." : "Sign"}</Button>
          </div>)}
      </div>
    </main>
  );
}
