"use client";
import { useState } from "react";
import Link from "next/link";
import { Copy, Phone, Mail, Plus, X, ExternalLink } from "lucide-react";
import type { Lead, ResearchLink } from "@/lib/types";
import { STAGES, STAGE_LABEL, EQUIP_LABEL, DISP_LABEL } from "@/lib/constants";
import { placeCall } from "@/lib/client";
import { EMAIL_FULL, useEmailFull } from "@/lib/mail-queue";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PriorityBadge, CopyBtn } from "./lead-intel";
import { ageMonths, copy, fillLink, fmtDate, fmtDateTime, fmtPhone, LocalTime, Sel } from "./util";

export type ColDef = { id: string; label: string; width: number; sort?: string; extra?: boolean; hidden?: boolean };
export const COLS: ColDef[] = [
  { id: "priority", label: "Priority", width: 90, sort: "priority" },
  { id: "score", label: "Score", width: 70, sort: "score" },
  { id: "prospect", label: "Prospect", width: 240, sort: "company" },
  { id: "leadType", label: "Lead type", width: 170 },
  { id: "opener", label: "Opener", width: 260 },
  { id: "hauling", label: "Hauling", width: 170, hidden: true },
  { id: "watchOuts", label: "Watch-outs", width: 180, hidden: true },
  { id: "tags", label: "Tags", width: 170 },
  { id: "notes", label: "Notes", width: 220 },
  { id: "contact", label: "Contact", width: 190 },
  { id: "state", label: "State", width: 110, sort: "state" },
  { id: "mcdot", label: "MC / DOT", width: 140, sort: "authorityDate" },
  { id: "trucks", label: "Trucks", width: 70, sort: "trucks" },
  { id: "authority", label: "Authority", width: 110 },
  { id: "stage", label: "Stage", width: 120, sort: "stage" },
  { id: "lastCall", label: "Last call", width: 130, sort: "lastCallAt" },
  { id: "lastActivity", label: "Last activity", width: 120, sort: "lastActivityAt" },
  { id: "step", label: "Sequence step", width: 140, sort: "nextDueAt" },
  { id: "followUp", label: "Follow-up", width: 130, sort: "followUpAt" },
  { id: "created", label: "Created", width: 100, extra: true },
  { id: "customerSince", label: "Customer since", width: 120, extra: true },
  { id: "owner", label: "Owner", width: 110 },
  { id: "targetRpm", label: "Target RPM", width: 100, extra: true },
  { id: "resources", label: "Resources", width: 160 },
];
export const colLabel = (id: string, scope: string) => id === "owner" && (scope === "opportunities" || scope === "customers") ? "Sales executive" : COLS.find(c => c.id === id)?.label ?? id;
export const scopeCols = (scope: string) => COLS.filter(c => !c.extra || ((scope === "opportunities" || scope === "customers") && (c.id !== "customerSince" || scope === "customers")));
export const defaultVisible = (scope: string) => scopeCols(scope).filter(c => !c.hidden).map(c => c.id).filter(id => !(["created"].includes(id) && scope === "accounts"));

const EQ_INFO: Record<string, { comm: string; acc: string; pic: string }> = {
  dry_van: { comm: "4-6%", acc: "Pallets, load locks, E-track straps", pic: "🚛" },
  reefer: { comm: "5-8%", acc: "Reefer unit, temp logger, pre-cool", pic: "❄️" },
  flatbed: { comm: "6-8%", acc: "Straps, chains, tarps, edge protectors", pic: "🏗️" },
  step_deck: { comm: "6-8%", acc: "Ramps, chains, binders", pic: "🏗️" },
  hotshot: { comm: "8-10%", acc: "Gooseneck, straps, ramps", pic: "🛻" },
  box_truck: { comm: "8-10%", acc: "Liftgate, pallet jack, straps", pic: "📦" },
  cargo_van: { comm: "8-10%", acc: "Straps, load bars", pic: "🚐" },
};
export function EquipChip({ e }: { e: string }) {
  const i = EQ_INFO[e];
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="secondary" size="xs" className="h-5 rounded-full px-2 text-[11px] font-normal" />}>{EQUIP_LABEL[e] ?? e}</PopoverTrigger>
      <PopoverContent align="start" className="w-64 gap-1 text-xs">
        <div className="text-3xl" aria-hidden>{i?.pic ?? "🚚"}</div>
        <div className="font-medium">{EQUIP_LABEL[e] ?? e}</div>
        <div>Typical dispatch commission: <b>{i?.comm ?? "6-10%"}</b></div>
        <div className="text-muted-foreground">Common accessories: {i?.acc ?? "Straps, load locks"}</div>
      </PopoverContent>
    </Popover>
  );
}

export const STAGE_CLS: Record<string, string> = { prospect: "bg-secondary", opportunity: "bg-primary/20 text-primary", qualified: "bg-primary/30 text-primary", trial: "bg-primary/40", customer: "bg-primary text-primary-foreground", cool_off: "bg-muted text-muted-foreground", disqualified: "bg-destructive/20 text-destructive", closed_lost: "bg-destructive/20 text-destructive" };

export type CellCtx = {
  scope: string;
  research: ResearchLink[];
  targetRpm: (id: string) => number | null | undefined;
  setTargetRpm: (id: string, v: number | null) => void;
  patch: (l: Lead, set: Record<string, unknown>) => void;
  tag: (l: Lead, add: string | null, remove?: string) => void;
  compose: (l: Lead) => void;
};

function EmailLink({ l, ctx }: { l: Lead; ctx: CellCtx }) {
  const full = useEmailFull();
  return (
    <>
      <Button variant="link" size="xs" disabled={full} className="h-auto min-w-0 justify-start gap-1 px-0 text-xs font-normal text-foreground hover:text-primary" onClick={() => ctx.compose(l)}><Mail className="shrink-0" /><span className="truncate">{l.email}</span></Button>
      {full && <span className="text-destructive">{EMAIL_FULL}</span>}
    </>
  );
}
function Notes({ l, ctx }: { l: Lead; ctx: CellCtx }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState("");
  if (!edit) return <Button variant="ghost" size="xs" className="line-clamp-2 h-auto w-full justify-start whitespace-pre-wrap px-1 text-left font-normal text-muted-foreground" onClick={() => { setV(l.note ?? ""); setEdit(true); }}>{l.note || "Add note…"}</Button>;
  return <Textarea autoFocus aria-label="Note" className="min-h-0 rounded-md p-1 text-xs md:text-xs" rows={3} value={v} onChange={e => setV(e.target.value)}
    onBlur={() => { setEdit(false); if (v !== (l.note ?? "")) ctx.patch(l, { note: v }); }} onKeyDown={e => { if (e.key === "Escape") setEdit(false); }} />;
}
function Tags({ l, ctx }: { l: Lead; ctx: CellCtx }) {
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-1">
      {l.tags.map(t => <Badge key={t} variant="secondary" className="gap-0.5 text-[11px]">{t}<Button variant="ghost" size="icon-xs" className="size-4" aria-label={`Remove ${t}`} onClick={() => ctx.tag(l, null, t)}><X /></Button></Badge>)}
      {adding ? <Input autoFocus aria-label="New tag" className="h-6 w-20 rounded-md px-1 text-xs md:text-xs" value={v} onChange={e => setV(e.target.value)}
        onBlur={() => { setAdding(false); if (v.trim()) ctx.tag(l, v.trim()); setV(""); }} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setV(""); setAdding(false); } }} />
        : <Button variant="outline" size="icon-xs" className="size-5 rounded-full border-dashed" aria-label="Add tag" onClick={() => setAdding(true)}><Plus /></Button>}
    </div>
  );
}

export function Cell({ id, l, ctx }: { id: string; l: Lead; ctx: CellCtx }) {
  const m = ageMonths(l.authorityDate);
  switch (id) {
    case "prospect": return (
      <div className="min-w-0">
        <Link href={`/prospecting/${l.id}`} className="block truncate font-medium hover:text-primary">{l.ownerName || l.company}</Link>
        {l.ownerName && <div className="truncate text-xs text-muted-foreground">{l.company}</div>}
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          {l.equipment.map(e => <EquipChip key={e} e={e} />)}
          {l.cargo.length > 0 && <span className="truncate text-[11px] text-muted-foreground">{l.cargo.slice(0, 2).join(", ")}</span>}
          {m != null && m < 12 && <Badge variant={m < 6 ? "destructive" : "secondary"} className="h-4 text-[10px]">{m < 6 ? "New auth" : "Young auth"} · {m} mo old</Badge>}
        </div>
      </div>);
    case "priority": return <PriorityBadge p={l.priority} />;
    case "score": return <span className="text-xs tabular-nums">{l.score ?? "-"}</span>;
    case "leadType": return <span className="text-xs">{l.leadType || "-"}</span>;
    case "opener": return <Opener l={l} />;
    case "hauling": return <span className="text-xs">{l.hauling || "-"}</span>;
    case "watchOuts": return <span className="text-xs text-muted-foreground">{l.watchOuts || "-"}</span>;
    case "tags": return <Tags l={l} ctx={ctx} />;
    case "notes": return <Notes l={l} ctx={ctx} />;
    case "contact": return (
      <div className="flex flex-col gap-0.5 text-xs">
        {l.phone ? <div className="flex items-center gap-1"><span className="tabular-nums">{fmtPhone(l.phone)}</span>
          <Button variant="ghost" size="icon-xs" className="size-4" aria-label="Copy phone" onClick={() => copy(l.phone!)}><Copy /></Button>
          <button type="button" aria-label="Copy number to call" title="Copy number" onClick={() => placeCall(l.phone!)} className="inline-flex items-center gap-0.5 rounded bg-primary px-1.5 py-0.5 text-primary-foreground"><Phone className="size-3" />Call</button></div> : <span className="text-muted-foreground">No phone</span>}
        {l.email ? <EmailLink l={l} ctx={ctx} /> : <span className="text-muted-foreground">No email</span>}
      </div>);
    case "state": return <div className="text-xs"><div>{l.state ?? "—"}{l.city ? ` · ${l.city}` : ""}</div><LocalTime lead={l} /></div>;
    case "mcdot": return (
      <div className="text-xs">
        {l.mcNumber && <div className="flex items-center gap-1">MC {l.mcNumber}<Button variant="ghost" size="icon-xs" className="size-4" aria-label="Copy MC" onClick={() => copy(l.mcNumber!)}><Copy /></Button></div>}
        {l.dotNumber && <div className="flex items-center gap-1">DOT {l.dotNumber}<Button variant="ghost" size="icon-xs" className="size-4" aria-label="Copy DOT" onClick={() => copy(l.dotNumber!)}><Copy /></Button></div>}
        {l.authorityDate && <div className="text-muted-foreground">{fmtDate(l.authorityDate)}{m != null ? ` (${m} mo)` : ""}</div>}
      </div>);
    case "trucks": return <span className="text-xs">{l.trucks ?? "—"}</span>;
    case "authority": return (
      <div className="flex items-center gap-1 text-xs">
        <Badge variant={l.authorityStatus === "active" ? "default" : "secondary"} className="h-4 text-[11px]">{l.authorityStatus ?? "unknown"}</Badge>
        {l.dotNumber && <a aria-label="SAFER" target="_blank" rel="noreferrer" href={fillLink(ctx.research.find(r => r.label === "SAFER")?.url ?? "https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=USDOT&query_string={dot}", l)}><ExternalLink className="size-3" /></a>}
      </div>);
    case "stage": return (
      <Sel label="Stage" className={`h-6 rounded-full px-2 ${STAGE_CLS[l.stage] ?? ""}`} value={l.stage} onChange={v => ctx.patch(l, { stage: v })} options={STAGES.map(s => ({ value: s, label: STAGE_LABEL[s] }))} />);
    case "lastCall": return l.lastCallAt ? <div className="text-xs">{fmtDate(l.lastCallAt)}<div className="text-muted-foreground">{DISP_LABEL[l.lastDisposition ?? ""] ?? l.lastDisposition}</div></div> : <span className="text-xs text-muted-foreground">—</span>;
    case "lastActivity": return <span className="text-xs">{fmtDate(l.lastActivityAt) || "—"}</span>;
    case "step": return l.sequenceId ? <div className="text-xs">{l.stepLabel ?? l.sequenceName}<div className="text-muted-foreground">{l.nextDueAt ? `due ${fmtDate(l.nextDueAt)}` : "done"}</div></div> : <span className="text-xs text-muted-foreground">—</span>;
    case "followUp": return l.followUpAt ? <span className={`text-xs ${new Date(l.followUpAt) < new Date() ? "text-destructive" : ""}`}>{fmtDateTime(l.followUpAt)}{l.followUpPriority ? ` · ${l.followUpPriority}` : ""}</span> : <span className="text-xs text-muted-foreground">—</span>;
    case "created": return <span className="text-xs">{fmtDate(l.createdAt)}</span>;
    case "customerSince": return <span className="text-xs">{fmtDate(l.updatedAt)}</span>;
    case "owner": return <span className="text-xs">{l.owner || "Unassigned"}</span>;
    case "targetRpm": return <RpmEdit id={l.id} ctx={ctx} />;
    case "resources": return <div className="flex flex-wrap gap-1 text-xs">{ctx.research.map(r => <a key={r.label} className="text-primary hover:underline" target="_blank" rel="noreferrer" href={fillLink(r.url, l)}>{r.label}</a>)}</div>;
  }
  return null;
}

function Opener({ l }: { l: Lead }) {
  const [open, setOpen] = useState(false);
  if (!l.opener) return <span className="text-xs text-muted-foreground">-</span>;
  return (
    <div className="text-xs">
      <button type="button" aria-expanded={open} title={open ? "Collapse" : "Click to expand"} onClick={() => setOpen(o => !o)} className={`block w-full cursor-pointer text-left ${open ? "whitespace-pre-wrap" : "line-clamp-2"}`}>{l.opener}</button>
      {open && <CopyBtn text={l.opener} label="Copy opener" className="mt-1" />}
    </div>
  );
}

function RpmEdit({ id, ctx }: { id: string; ctx: CellCtx }) {
  const cur = ctx.targetRpm(id);
  const [v, setV] = useState<string | null>(null);
  return <Input aria-label="Target RPM" inputMode="decimal" placeholder="$/mi" className="h-6 w-16 rounded-md px-1 text-xs md:text-xs" value={v ?? (cur ?? "")}
    onChange={e => setV(e.target.value)} onBlur={() => { if (v !== null) ctx.setTargetRpm(id, v.trim() === "" || isNaN(Number(v)) ? null : Number(v)); setV(null); }} />;
}
