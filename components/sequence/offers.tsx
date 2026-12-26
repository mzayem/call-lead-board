"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStore, useSettings } from "@/lib/store";
import { afterSend, api, logActivity } from "@/lib/client";
import { EMAIL_FULL, queueMail, useEmailFull } from "@/lib/mail-queue";
import type { Lead, LoadOffer } from "@/lib/types";
import { toast } from "@/components/app/toast";
import { confirmDialog } from "@/components/app/lead-bits";
import { blankOffer, parseLoadText, rpmAllIn, rpmLoaded, commissionAmt, money, offerLink, TRAILER_LENGTHS, type OfferFields } from "@/lib/offers";
import { Field, Modal, Sel, PromptDialog, isEmail } from "./ui";

type Offer = LoadOffer & Partial<OfferFields>;
const asFields = (o: Offer): OfferFields => ({ ...blankOffer(), ...(o as unknown as OfferFields) });

async function publicPayload(o: Offer, settings: { userName: string; company: string }) {
  const f = asFields(o);
  return { origin: f.origin, destination: f.destination, deadhead: f.deadhead, miles: f.miles, rate: f.rate, weight: f.weight, commodity: f.commodity, pickup: f.pickup, delivery: f.delivery, trailer: f.trailer, notes: f.notes, logo: f.logo, theme: f.theme, carrier: f.customerName ?? "", dispatcher: settings.userName, company: settings.company };
}

function OfferEditor({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const [, setOffers] = useStore("loadOffers"); const [settings] = useSettings();
  const [o, setO] = React.useState<Offer>(offer); const f = asFields(o);
  const [paste, setPaste] = React.useState(""); const [custs, setCusts] = React.useState<Lead[]>([]);
  React.useEffect(() => { api<{ rows: Lead[] }>("/api/leads?stages=customer,trial&per=150").then(r => setCusts(r.rows)).catch(() => {}); }, []);
  const up = (p: Partial<OfferFields>) => setO(x => ({ ...x, ...p }));
  const numIn = (k: "deadhead" | "miles" | "rate" | "weight", label: string) => <Field label={label}><Input type="number" min={0} value={f[k] || ""} onChange={e => up({ [k]: Number(e.target.value) })} /></Field>;
  const save = (keepOpen = false) => {
    setOffers(p => p.some(x => x.id === o.id) ? p.map(x => x.id === o.id ? o : x) : [o, ...p]);
    if (!keepOpen) { toast.success("Offer saved"); onClose(); }
  };
  const logo = (file?: File) => {
    if (!file) return; if (file.size > 100_000) return toast.error("Logo must be under 100KB");
    const r = new FileReader(); r.onload = () => up({ logo: String(r.result) }); r.readAsDataURL(file);
  };
  const [ask, setAsk] = React.useState(false);
  const emailFull = useEmailFull();
  const submitAsk = (to: string) => { setAsk(false); if (!isEmail(to)) return toast.error("Invalid email"); queueMail({ key: `offer-preview:${o.id}:${to}`, label: `offer preview to ${to}`, send: () => sendTo(to, "[Preview] ") }); };
  const summary = `${f.origin} to ${f.destination}, ${money(f.rate)}`;
  const link = async () => offerLink("offer", await publicPayload(o, settings));
  const sendTo = async (to: string, subjectPrefix: string) => {
    const url = await link();
    await api("/api/email/send", { method: "POST", json: { to, subject: `${subjectPrefix}Load offer: ${summary}`, text: `Hi ${f.customerName || "there"},\n\nI have a load for you: ${summary}${f.pickup ? `, pickup ${f.pickup}` : ""}.\n\nView and respond here:\n${url}\n\n${settings.userName}` } });
  };
  return (
    <Modal open onClose={onClose} title={offer.createdAt && asFields(offer).origin ? "Edit offer" : "New offer"} wide>
      <div className="space-y-3">
        <PromptDialog open={ask} title="Email me a preview" label="Email the preview to" onSubmit={submitAsk} onClose={() => setAsk(false)} />
        <Field label="Paste & parse raw load text"><div className="flex gap-2"><Textarea rows={2} value={paste} placeholder="Archbold, OH to Irving, TX / PU today / 2,000 lbs / $1,850" onChange={e => setPaste(e.target.value)} />
          <Button variant="outline" onClick={() => { const p = parseLoadText(paste); up(p); toast.success(`Parsed ${Object.keys(p).length} fields`); }}>Parse</Button></div></Field>
        <div className="grid gap-2 md:grid-cols-2">
          <Field label="Customer (customer or trial)"><Sel value={f.customerId ?? ""} placeholder="Choose customer..." onChange={v => { const c = custs.find(x => x.id === v); up({ customerId: c?.id, customerName: c ? (c.ownerName || c.company) : "", customerEmail: c?.email ?? "" }); }} options={[{ value: "", label: "Choose customer..." }, ...custs.map(c => ({ value: c.id, label: `${c.ownerName || c.company} · ${c.company}` }))]} /></Field>
          <Field label="Customer email"><Input value={f.customerEmail ?? ""} onChange={e => up({ customerEmail: e.target.value })} /></Field>
          <Field label="Origin"><Input value={f.origin} onChange={e => up({ origin: e.target.value })} /></Field>
          <Field label="Destination"><Input value={f.destination} onChange={e => up({ destination: e.target.value })} /></Field>
          {numIn("deadhead", "Deadhead mi")}{numIn("miles", "Loaded miles")}{numIn("rate", "Rate $")}{numIn("weight", "Weight lbs")}
          <Field label="Commodity"><Input value={f.commodity} onChange={e => up({ commodity: e.target.value })} /></Field>
          <Field label="Link theme"><Sel value={f.theme} onChange={v => up({ theme: v as OfferFields["theme"] })} options={[{ value: "cream", label: "Cream" }, { value: "white", label: "White" }, { value: "dark", label: "Dark" }]} /></Field>
          <Field label="Pickup"><Input type="datetime-local" value={/^\d{4}-/.test(f.pickup) ? f.pickup : ""} onChange={e => up({ pickup: e.target.value })} /></Field>
          <Field label="Delivery"><Input type="datetime-local" value={/^\d{4}-/.test(f.delivery) ? f.delivery : ""} onChange={e => up({ delivery: e.target.value })} /></Field>
        </div>
        {f.pickup && !/^\d{4}-/.test(f.pickup) && <div className="text-xs text-muted-foreground">Parsed pickup: {f.pickup}</div>}
        <div><div className="mb-1 text-xs text-muted-foreground">Trailer length (ft)</div><div className="flex flex-wrap gap-1">
          {TRAILER_LENGTHS.map(n => <Button key={n} type="button" size="xs" variant={f.trailer.includes(n) ? "default" : "outline"} aria-pressed={f.trailer.includes(n)} onClick={() => up({ trailer: f.trailer.includes(n) ? f.trailer.filter(x => x !== n) : [...f.trailer, n] })}>{n}</Button>)}</div></div>
        <Field label="Notes"><Textarea rows={2} value={f.notes} onChange={e => up({ notes: e.target.value })} /></Field>
        <div className="flex items-center gap-3 text-sm"><Field label="Logo (under 100KB)"><Input type="file" accept="image/*" onChange={e => logo(e.target.files?.[0])} /></Field>
          {f.logo && <><img src={f.logo} alt="Logo" className="h-8" /><Button size="xs" variant="ghost" onClick={() => up({ logo: undefined })}>Remove</Button></>}</div>
        <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-2 text-sm">
          <div>RPM loaded<div className="font-medium">${rpmLoaded(f).toFixed(2)}</div></div>
          <div>RPM all-in<div className="font-medium">${rpmAllIn(f).toFixed(2)}</div></div>
          <div>Commission ({settings.commissionRate}%)<div className="font-medium">{money(commissionAmt(f, settings.commissionRate))}</div></div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={async () => { const u = await link(); window.open(u, "_blank"); }}>Open the link</Button>
          <Button variant="outline" disabled={emailFull} onClick={() => setAsk(true)}>{emailFull ? EMAIL_FULL : "Email me a preview"}</Button>
          <Button variant="secondary" disabled={emailFull} onClick={() => {
            if (!isEmail(f.customerEmail)) return toast.error("Customer email required");
            save(true);
            const queuedNow = queueMail({ key: `offer:${o.id}`, label: `offer to ${f.customerEmail}`, send: async () => {
              await sendTo(f.customerEmail!, "");
              await afterSend(async () => { if (f.customerId) await logActivity({ leadId: f.customerId, type: "offer", subject: summary }); });
            } });
            if (queuedNow) onClose();
          }}>{emailFull ? EMAIL_FULL : "Send now"}</Button>
          <Button onClick={() => save()}>Save</Button>
        </div>
      </div>
    </Modal>
  );
}

export function OffersTab() {
  const [offers, setOffers] = useStore("loadOffers"); const [settings] = useSettings();
  const [tab, setTab] = React.useState<"new" | "accepted" | "passed" | "all">("new");
  const [edit, setEdit] = React.useState<Offer | null>(null);
  const list = offers as Offer[];
  const cnt = (s: string) => list.filter(o => o.status === s).length;
  const shown = list.filter(o => tab === "all" || o.status === tab);
  const mark = (id: string, status: Offer["status"]) => setOffers(p => p.map(o => o.id === id ? { ...o, status } : o));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={tab} onValueChange={v => setTab(v as typeof tab)}><TabsList>{(["new", "accepted", "passed", "all"] as const).map(t => <TabsTrigger key={t} value={t}>{t[0].toUpperCase() + t.slice(1)} ({t === "all" ? list.length : cnt(t)})</TabsTrigger>)}</TabsList></Tabs>
        <span className="ml-2 text-sm text-muted-foreground">Commission rate {settings.commissionRate}%</span>
        <Button className="ml-auto" onClick={() => setEdit({ id: `o-${Date.now().toString(36)}`, status: "new", createdAt: new Date().toISOString(), ...blankOffer() })}>New offer</Button>
      </div>
      <div className="divide-y divide-border rounded-xl border border-border">
        {shown.map(o => { const f = asFields(o); return (
          <div key={o.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1"><div className="font-medium">{f.origin || "?"} to {f.destination || "?"}</div>
              <div className="text-xs text-muted-foreground">{f.customerName || "No customer"} · {money(f.rate)} · ${rpmLoaded(f).toFixed(2)}/mi · commission {money(commissionAmt(f, settings.commissionRate))}</div></div>
            <Badge variant="secondary">{o.status}</Badge>
            {o.status === "new" && <><Button size="xs" variant="outline" onClick={() => mark(o.id, "accepted")}>Accepted</Button><Button size="xs" variant="outline" onClick={() => mark(o.id, "passed")}>Passed</Button></>}
            <Button size="xs" variant="secondary" onClick={() => setEdit(o)}>Edit</Button>
            <Button size="xs" variant="destructive" onClick={async () => { if (await confirmDialog("Delete this offer?")) setOffers(p => p.filter(x => x.id !== o.id)); }}>Delete</Button>
          </div>); })}
        {!shown.length && <div className="p-6 text-center text-sm text-muted-foreground">No offers here.</div>}
      </div>
      {edit && <OfferEditor offer={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
