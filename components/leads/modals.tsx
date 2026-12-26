"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Pie, PieChart, Cell as PCell, ResponsiveContainer, Tooltip } from "recharts";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { Lead } from "@/lib/types";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/app/toast";
import { api, enrol, getLead, SentButNotSaved, sendLeadEmail } from "@/lib/client";
import { EMAIL_FULL, inMailQueue, queueMail, startBatch, useEmailFull } from "@/lib/mail-queue";
import { withSignature } from "@/lib/signature";
import { useSettings, useStore, notifyChanged } from "@/lib/store";
import { renderTemplate } from "@/lib/sequence";
import { EQUIPMENT, EQUIP_LABEL, SCOPES, STAGES, STAGE_LABEL, STATE_NAMES } from "@/lib/constants";
import { Checkbox } from "@/components/ui/checkbox";
import { fetchAll, ageMonths, Sel } from "./util";
import { COLS, colLabel, scopeCols, defaultVisible } from "./columns";
import { QUICK_ALL } from "./filters";

export type Target = { ids?: string[]; query?: string; count: number };
type BaseProps = { open: boolean; onClose: () => void };
const Modal = ({ open, onClose, title, children, wide }: BaseProps & { title: string; children: React.ReactNode; wide?: boolean }) => (
  <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className={wide ? "sm:max-w-2xl" : "sm:max-w-lg"}><DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>{children}</DialogContent>
  </Dialog>
);
const Lbl = ({ t, children }: { t: string; children: React.ReactNode }) => <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">{t}{children}</label>;

type Settings = ReturnType<typeof useSettings>[0];
function compose(l: Lead, subject: string, body: string, settings: Settings) {
  return { to: l.email!, subject: renderTemplate(subject, l, settings.userName, settings.company), ...withSignature(renderTemplate(body, l, settings.userName, settings.company), settings) };
}
const sendOne = async (l: Lead, subject: string, body: string, settings: Settings) => sendLeadEmail(await getLead(l.id), compose(l, subject, body, settings));

/** Spaced-out send that carries on after the dialog closes; single emails can slot in between. */
async function sendBatch(leads: Lead[], subject: string, body: string, settings: Settings, release: () => void) {
  let stopped = false, sent = 0;
  const failed: string[] = [];
  const t = toast.loading(`Sending 0/${leads.length} emails…`, { label: "Stop", onClick: () => { stopped = true; } });
  try {
    for (const [i, l] of leads.entries()) {
      if (stopped) break;
      try { await inMailQueue(() => sendOne(l, subject, body, settings)); sent++; }
      catch (e) {
        if (e instanceof SentButNotSaved) { sent++; toast.error(`${l.company}: ${e.message}`); }
        else { failed.push(l.company); if (/cap/i.test((e as Error).message)) { toast.error((e as Error).message); break; } }
      }
      t.update(`Sending ${i + 1}/${leads.length} emails…`, i + 1, leads.length);
      if (i === leads.length - 1) break;
      const ms = settings.sendSpacingSec * 1000 * (0.7 + Math.random() * 0.6);
      for (let w = 0; w < ms && !stopped; w += 500) await new Promise(r => setTimeout(r, Math.min(500, ms - w)));
    }
  } finally { release(); }
  const summary = `Sent ${sent} of ${leads.length} email(s)`;
  if (failed.length) t.error(`${summary}. Failed: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? ` and ${failed.length - 3} more` : ""}`);
  else t.success(summary);
}

export function BulkEmailModal({ open, onClose, resolve, preset }: BaseProps & { resolve: () => Promise<Lead[]>; preset?: Lead[] }) {
  const [settings] = useSettings();
  const [templates] = useStore("templates");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [subject, setSubject] = useState(""); const [body, setBody] = useState("");
  const [tpl, setTpl] = useState("");
  const emailFull = useEmailFull();
  useEffect(() => { if (open) { (preset ? Promise.resolve(preset) : resolve()).then(l => setLeads(l.filter(x => x.email))).catch(e => toast.error(e.message)); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id: string) => { const t = templates.find(x => x.id === id); if (t) { setSubject(t.subject); setBody(t.body); } };
  function run() {
    if (leads.length === 1) {
      const l = leads[0];
      if (queueMail({ key: `lead:${l.id}`, label: `email to ${l.company}`, send: () => sendOne(l, subject, body, settings) })) onClose();
      return;
    }
    const release = startBatch();
    if (!release) return toast.info("A batch of emails is already going out");
    void sendBatch(leads, subject, body, settings, release);
    onClose();
  }
  return (
    <Modal open={open} onClose={onClose} title={`Email ${leads.length} selected`} wide>
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted-foreground">Only leads with an email are included. Sends in the background, one by one, about {settings.sendSpacingSec}s apart (±30%). Keep this tab open.</p>
        <Sel label="Template" className="w-full" value={tpl} onChange={v => { setTpl(v); pick(v); }} options={[{ value: "", label: "Pick a template…" }, ...templates.map(t => ({ value: t.id, label: t.name }))]} />
        <Lbl t="Subject"><Input value={subject} onChange={e => setSubject(e.target.value)} /></Lbl>
        <Lbl t="Body (merge fields like {{first}} {{company}})"><Textarea rows={8} value={body} onChange={e => setBody(e.target.value)} /></Lbl>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Close</Button><Button disabled={emailFull || !subject || !body || !leads.length} onClick={run}>{emailFull ? EMAIL_FULL : `Send ${leads.length}`}</Button>
      </DialogFooter>
    </Modal>
  );
}

export function SequenceModal({ open, onClose, resolve }: BaseProps & { resolve: () => Promise<Lead[]> }) {
  const [seqs] = useStore("sequences");
  const [id, setId] = useState(""); const [date, setDate] = useState(new Date().toISOString().slice(0, 10)); const [busy, setBusy] = useState(false);
  async function go() {
    const seq = seqs.find(s => s.id === id); if (!seq) return;
    setBusy(true);
    const t = toast.loading(`Adding to ${seq.name}…`);
    try { const ls = await resolve(); const [y, m, d] = date.split("-").map(Number); await enrol(ls.map(l => l.id), seq, new Date(y, m - 1, d, 9)); t.success(`Added ${ls.length} to ${seq.name}`); onClose(); }
    catch (e) { t.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Add to sequence">
      <div className="flex flex-col gap-3">
        <Lbl t="Sequence"><Sel className="w-full" value={id} onChange={setId} options={[{ value: "", label: "Choose…" }, ...seqs.map(s => ({ value: s.id, label: s.name }))]} /></Lbl>
        <Lbl t="Day 1 date"><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></Lbl>
      </div>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!id || busy} onClick={go}>{busy ? "Adding…" : "Add"}</Button></DialogFooter>
    </Modal>
  );
}

export function BulkEditModal({ open, onClose, target, owners }: BaseProps & { target: Target; owners: string[] }) {
  const [stage, setStage] = useState(""); const [owner, setOwner] = useState(""); const [add, setAdd] = useState(""); const [rem, setRem] = useState(""); const [busy, setBusy] = useState(false);
  async function go() {
    const set: Record<string, unknown> = {}; if (stage) set.stage = stage; if (owner) set.owner = owner === "__none__" ? null : owner;
    setBusy(true);
    const t = toast.loading(`Updating ${target.count} lead(s)…`);
    try {
      await api("/api/leads/bulk", { method: "PATCH", json: { ...(target.query !== undefined ? { query: target.query } : { ids: target.ids }), set, addTags: add.split(",").map(s => s.trim()).filter(Boolean), removeTags: rem.split(",").map(s => s.trim()).filter(Boolean) } });
      notifyChanged(); t.success(`Updated ${target.count} lead(s)`); onClose();
    } catch (e) { t.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title={`Bulk edit ${target.count} lead(s)`}>
      <div className="flex flex-col gap-3">
        <Lbl t="Stage"><Sel className="w-full" value={stage} onChange={setStage} options={[{ value: "", label: "No change" }, ...STAGES.map(s => ({ value: s, label: STAGE_LABEL[s] }))]} /></Lbl>
        <Lbl t="Owner"><Sel className="w-full" value={owner} onChange={setOwner} options={[{ value: "", label: "No change" }, { value: "__none__", label: "Unassigned" }, ...owners.map(o => ({ value: o, label: o }))]} /></Lbl>
        <Lbl t="Add tags (comma separated)"><Input value={add} onChange={e => setAdd(e.target.value)} /></Lbl>
        <Lbl t="Remove tags (comma separated)"><Input value={rem} onChange={e => setRem(e.target.value)} /></Lbl>
      </div>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || (!stage && !owner && !add && !rem)} onClick={go}>Apply</Button></DialogFooter>
    </Modal>
  );
}

const DIMS = ["State", "Equipment", "Authority age", "Stage"] as const;
const PAL = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--primary)", "var(--muted-foreground)"];
const ageLabel = (l: Lead) => { const m = ageMonths(l.authorityDate); return m == null ? "Unknown" : m < 6 ? "<6 mo" : m < 12 ? "6–12 mo" : m < 24 ? "1–2 yr" : m < 48 ? "2–4 yr" : "4+ yr"; };
export function ChartModal({ open, onClose, query }: BaseProps & { query: string }) {
  const [rows, setRows] = useState<Lead[]>([]); const [n, setN] = useState(0); const [dim, setDim] = useState<(typeof DIMS)[number]>("State"); const [doneQuery, setDoneQuery] = useState<string | null>(null);
  const loading = open && doneQuery !== query;
  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetchAll(query, 5000, setN).then(r => { if (alive) setRows(r); }).catch(e => toast.error(e.message)).finally(() => { if (alive) setDoneQuery(query); });
    return () => { alive = false; };
  }, [open, query]);
  const counts = new Map<string, number>();
  for (const l of rows) {
    const keys = dim === "State" ? [l.state ? `${l.state}` : "Unknown"] : dim === "Equipment" ? (l.equipment.length ? l.equipment.map(e => EQUIP_LABEL[e] ?? e) : ["Unknown"]) : dim === "Stage" ? [STAGE_LABEL[l.stage] ?? l.stage] : [ageLabel(l)];
    for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const data = [...counts.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  const top = data.slice(0, 20); const max = top[0]?.value ?? 1;
  return (
    <Modal open={open} onClose={onClose} title="Chart these accounts" wide>
      <div className="flex gap-1">{DIMS.map(d => <Chip key={d} size="sm" active={d === dim} onClick={() => setDim(d)}>{d}</Chip>)}</div>
      {loading ? <p className="text-sm text-muted-foreground">Loading {n}…</p> : (
        <div className="grid gap-4 sm:grid-cols-2">
          <ul className="max-h-72 space-y-1 overflow-auto pr-2 text-xs">{top.map(d => <li key={d.name} className="flex items-center gap-2"><span className="w-24 shrink-0 truncate">{dim === "State" ? STATE_NAMES[d.name] ?? d.name : d.name}</span><div className="h-3 flex-1 rounded bg-muted"><div className="h-full rounded bg-primary" style={{ width: `${d.value / max * 100}%` }} /></div><span className="w-10 text-right tabular-nums">{d.value}</span></li>)}</ul>
          <div className="h-64"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={top.slice(0, 8)} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" stroke="none">{top.slice(0, 8).map((_, i) => <PCell key={i} fill={PAL[i % PAL.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
        </div>)}
      <p className="text-xs text-muted-foreground">{rows.length} account(s){rows.length >= 5000 ? " (capped at 5000)" : ""}</p>
    </Modal>
  );
}

function pickFmcsa(r: unknown) {
  const o = r as { carrier?: unknown; results?: unknown[]; rows?: unknown[] } | null | undefined;
  const c = (o?.carrier ?? o?.results?.[0] ?? o?.rows?.[0] ?? (Array.isArray(r) ? r[0] : r)) as Record<string, unknown> | null | undefined;
  if (!c || typeof c !== "object") return null;
  const s = (...k: string[]) => { for (const x of k) if (c[x] != null && c[x] !== "") return String(c[x]); return ""; };
  const company = s("company", "legalName", "legal_name", "name", "dbaName");
  if (!company) return null;
  return { company, ownerName: s("ownerName", "officer", "company_officer_1"), city: s("city", "phyCity", "phy_city"), state: s("state", "phyState", "phy_state"), dotNumber: s("dotNumber", "dot", "dot_number"), mcNumber: s("mcNumber", "mc"), trucks: Number(s("trucks", "powerUnits", "power_units")) || null, phone: s("phone"), email: s("email", "email_address"), equipment: Array.isArray(c.equipment) ? c.equipment : [], authorityDate: s("authorityDate", "addDate"), authorityStatus: s("authorityStatus") };
}
export function AddCarrierModal({ open, onClose, scope }: BaseProps & { scope: string }) {
  const [mode, setMode] = useState<"lookup" | "manual">("lookup");
  const [qt, setQt] = useState("dot"); const [qv, setQv] = useState(""); const [found, setFound] = useState<ReturnType<typeof pickFmcsa>>(null); const [busy, setBusy] = useState(false);
  const [dupId, setDupId] = useState<string | null>(null);
  const [m, setM] = useState<Record<string, string>>({ stage: SCOPES[scope]?.[0] ?? "prospect" });
  const up = (k: string, v: string) => setM(x => ({ ...x, [k]: v }));
  async function lookup() { setBusy(true); setFound(null); setDupId(null); try { const r = await api(`/api/fmcsa?${qt}=${encodeURIComponent(qv.trim())}`); const f = pickFmcsa(r); if (!f) toast.error("No carrier found"); setFound(f); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }
  async function add(body: Record<string, unknown>) {
    setBusy(true); setDupId(null);
    try { const r = await api<{ duplicate?: boolean; id: string }>("/api/leads", { method: "POST", json: body }); if (r.duplicate) setDupId(r.id); else { notifyChanged(); toast.success("Carrier added"); onClose(); } }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const stage = SCOPES[scope]?.[0] ?? "prospect";
  return (
    <Modal open={open} onClose={onClose} title="Add carrier" wide>
      <div className="flex gap-1"><Chip size="sm" active={mode === "lookup"} onClick={() => setMode("lookup")}>Look up</Chip><Chip size="sm" active={mode === "manual"} onClick={() => setMode("manual")}>Enter yourself</Chip></div>
      {dupId && <p className="rounded bg-muted p-2 text-sm">Already in your accounts. <Link className="text-primary underline" href={`/prospecting/${dupId}`}>Open it</Link></p>}
      {mode === "lookup" ? (
        <div className="flex flex-col gap-3">
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); lookup(); }}>
            <Sel label="Lookup by" value={qt} onChange={setQt} options={[{ value: "dot", label: "USDOT" }, { value: "mc", label: "MC" }, { value: "name", label: "Name" }]} />
            <Input aria-label="Lookup value" value={qv} onChange={e => setQv(e.target.value)} placeholder="Number or name" /><Button type="submit" loading={busy} disabled={!qv.trim()}>Look up</Button>
          </form>
          {found && <div className="rounded-xl border border-border p-3 text-sm">
            <div className="font-medium">{found.company}</div>
            <div className="text-xs text-muted-foreground">{[found.ownerName, [found.city, found.state].filter(Boolean).join(", "), found.dotNumber && `DOT ${found.dotNumber}`, found.mcNumber && `MC ${found.mcNumber}`, found.trucks && `${found.trucks} trucks`, found.phone, found.email].filter(Boolean).join(" · ")}</div>
            <Button className="mt-2" size="sm" disabled={busy} onClick={() => add({ ...found, trucks: found.trucks ?? undefined, stage, source: "fmcsa" })}>Add to accounts</Button>
          </div>}
        </div>
      ) : (
        <form className="grid grid-cols-2 gap-2" onSubmit={e => { e.preventDefault(); if (!m.company?.trim()) return toast.error("Company is required"); add({ ...m, trucks: m.trucks ? Number(m.trucks) : undefined, equipment: m.equipment ? [m.equipment] : [], note: m.note, source: "manual" }); }}>
          {([["company", "Company*"], ["ownerName", "Prospect name"], ["phone", "Phone"], ["email", "Email"], ["state", "State"], ["dotNumber", "DOT"], ["mcNumber", "MC"], ["trucks", "Trucks"]] as const).map(([k, l]) => <Lbl key={k} t={l}><Input value={m[k] ?? ""} onChange={e => up(k, e.target.value)} /></Lbl>)}
          <Lbl t="Equipment"><Sel className="w-full" value={m.equipment ?? ""} onChange={v => up("equipment", v)} options={[{ value: "", label: "—" }, ...EQUIPMENT.map(x => ({ value: x, label: EQUIP_LABEL[x] }))]} /></Lbl>
          <Lbl t="Stage"><Sel className="w-full" value={m.stage} onChange={v => up("stage", v)} options={STAGES.map(s => ({ value: s, label: STAGE_LABEL[s] }))} /></Lbl>
          <div className="col-span-2"><Lbl t="First note"><Textarea rows={2} value={m.note ?? ""} onChange={e => up("note", e.target.value)} /></Lbl></div>
          <div className="col-span-2 flex justify-end"><Button type="submit" loading={busy}>Save</Button></div>
        </form>
      )}
    </Modal>
  );
}

export function ColumnsModal({ open, onClose, scope }: BaseProps & { scope: string }) {
  const [cols, setCols] = useStore("columns");
  const all = scopeCols(scope).map(c => c.id);
  const dv = defaultVisible(scope);
  const cur = cols[scope] ?? { visible: dv, order: all };
  const isOn = (id: string) => cur.visible.includes(id) || (!cur.order.includes(id) && dv.includes(id));
  const order = [...cur.order.filter(i => all.includes(i)), ...all.filter(i => !cur.order.includes(i))];
  const save = (p: Partial<typeof cur>) => setCols(c => ({ ...c, [scope]: { ...cur, order, ...p } }));
  const move = (i: number, d: number) => { const o = [...order]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; save({ order: o }); };
  const quick = cur.quick ?? ["q", "priority", "ages", "states", "equipment", "tag", "saved"];
  return (
    <Modal open={open} onClose={onClose} title="Columns & quick filters">
      <div className="max-h-64 overflow-auto">{order.map((id, i) => (
        <div key={id} className="flex items-center gap-2 py-0.5 text-sm">
          <label className="flex flex-1 items-center gap-2"><Checkbox checked={isOn(id)} onCheckedChange={c => save({ visible: c ? [...cur.visible.filter(x => x !== id), id] : cur.visible.filter(x => x !== id), order })} />{colLabel(id, scope)}</label>
          <Button variant="ghost" size="icon-xs" aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp /></Button><Button variant="ghost" size="icon-xs" aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown /></Button>
        </div>))}</div>
      <div><p className="mb-1 text-xs font-medium text-muted-foreground">Pinned quick filters</p><div className="flex flex-wrap gap-x-3">{QUICK_ALL.map(([k, l]) => <label key={k} className="flex items-center gap-1 text-sm"><Checkbox checked={quick.includes(k)} onCheckedChange={c => save({ quick: c ? [...quick, k] : quick.filter(x => x !== k) })} />{l}</label>)}</div></div>
      <DialogFooter><Button variant="outline" onClick={() => save({ visible: dv, order: all, quick: undefined })}>Reset</Button><Button onClick={onClose}>Done</Button></DialogFooter>
    </Modal>
  );
}
void COLS;
