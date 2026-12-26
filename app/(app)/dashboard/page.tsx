"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { api, toQuery, nextDueLead } from "@/lib/client";
import { onChanged, useSettings, useStore, smtpReady, smtpFrom } from "@/lib/store";
import { DISP_LABEL } from "@/lib/constants";
import type { Activity, Lead } from "@/lib/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sel } from "@/components/leads/util";
import { PageHeader } from "@/components/app/lead-bits";
import { toast } from "@/components/app/toast";
import { RANGES, rangeBounds, type RangeKey } from "@/components/dashboard/range";

type Stats = { byStage: Record<string, number>; sequences: { id: string; name: string; enrolled: number; due: number }[]; followUps: { open: number; overdue: number }; total: number; due: number };
const CARDS = [["kpis", "KPI tiles"], ["sequence", "Active sequence"], ["email", "Email account"], ["followups", "Follow-ups"], ["book", "Book of business"], ["table", "Detailed view"]] as const;
const isOpp = (a: Activity) => a.type === "stage" && /->\s*opportunity\s*$/i.test((a.note || a.subject || "").trim());
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 + "%" : "0%");

async function fetchActivity(range: RangeKey, cf: string, ct: string) {
  const b = rangeBounds(range, cf, ct);
  const all: Activity[] = [];
  for (let page = 1; page <= 40; page++) {
    const q = toQuery({ from: b.from?.toISOString(), to: b.to?.toISOString(), limit: 500, page });
    const r = await api<{ rows: Activity[]; total: number }>(`/api/activity?${q}`);
    all.push(...r.rows);
    if (!r.rows.length || all.length >= r.total || all.length >= 20000) break;
  }
  return all;
}

export default function DashboardPage() {
  const router = useRouter();
  const [settings, setSettings] = useSettings();
  const [sequences] = useStore("sequences");
  const [range, setRange] = useState<RangeKey>("today");
  const [cf, setCf] = useState(""); const [ct, setCt] = useState("");
  const [rows, setRows] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<Stats | null>(null);
  const [smtp] = useStore("smtp");
  const [fups, setFups] = useState<Lead[]>([]);
  const [edit, setEdit] = useState(false);
  const [pg, setPg] = useState(0);
  const hidden = settings.hiddenCards || [];
  const show = (k: string) => !hidden.includes(k);

  // Show the spinner and go back to the first page when the range changes.
  const rangeId = `${range}|${cf}|${ct}`;
  const [shownRange, setShownRange] = useState(rangeId);
  if (shownRange !== rangeId) { setShownRange(rangeId); setLoading(true); setPg(0); }

  const load = useCallback(() => fetchActivity(range, cf, ct)
    .then(setRows)
    .catch((e: Error) => { toast.error(e.message); })
    .finally(() => setLoading(false)), [range, cf, ct]);
  const loadSide = useCallback(async () => {
    api<Stats>(`/api/leads/stats?since=${encodeURIComponent(new Date(new Date().setHours(0, 0, 0, 0)).toISOString())}`).then(setStats).catch(() => {});
    api<{ rows: Lead[] }>(`/api/leads?${toQuery({ followUp: "has", sort: "followUpAt", dir: "asc", per: 5 })}`).then(r => setFups(r.rows)).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadSide(); return onChanged(() => { load(); loadSide(); }); }, [load, loadSide]);

  const k = useMemo(() => {
    const dials = rows.filter(a => a.type === "call").length;
    const connects = rows.filter(a => a.type === "call" && a.connected).length;
    const opps = rows.filter(isOpp).length;
    const emails = rows.filter(a => a.type === "email").length;
    return { dials, connects, opps, emails };
  }, [rows]);
  const detail = useMemo(() => rows.filter(a => a.type === "call" || a.type === "email" || isOpp(a)).sort((a, b) => +new Date(b.at) - +new Date(a.at)), [rows]);
  const perDay = useMemo(() => {
    const m = new Map<string, number>();
    rows.filter(a => a.type === "call").forEach(a => { const d = new Date(a.at).toISOString().slice(5, 10); m.set(d, (m.get(d) || 0) + 1); });
    return [...m].sort().slice(-31).map(([d, dials]) => ({ d, dials }));
  }, [rows]);

  const toggleCard = (key: string) => setSettings(s => ({ ...s, hiddenCards: s.hiddenCards.includes(key) ? s.hiddenCards.filter(x => x !== key) : [...s.hiddenCards, key] }));
  const rangeLabel = RANGES.find(r => r.key === range)!.label;
  const share = async () => {
    const t = `${settings.userName || "Dashboard"} - ${rangeLabel}\nDials: ${k.dials}\nConnects: ${k.connects} (${pct(k.connects, k.dials)})\nOpportunities created: ${k.opps}\nConnect to Opp: ${pct(k.opps, k.connects)}\nEmails sent: ${k.emails}`;
    try { await navigator.clipboard.writeText(t); toast.success("Summary copied"); } catch { toast.error("Copy failed"); }
  };
  const run = async () => {
    const id = settings.activeSequenceId; if (!id) return toast.error("Choose a sequence first");
    try {
      const n = await nextDueLead(id);
      if (!n) return toast.error("Nothing due today in this sequence");
      if (n.resumed) toast.success("Resuming where you left off");
      router.push(`/prospecting/${n.id}?queue=1`);
    } catch (e) { toast.error((e as Error).message); }
  };

  const card = "rounded-lg border border-border bg-card p-4";
  const inp = "h-7 w-32 text-xs";
  const bs = stats?.byStage || {};
  const tiles: [string, string | number][] = [["Dials", k.dials], ["Connects", k.connects], ["Connect rate", pct(k.connects, k.dials)], ["Opportunities created", k.opps], ["Connect → Opp", pct(k.opps, k.connects)], ["Emails sent", k.emails]];
  const pages = Math.max(1, Math.ceil(detail.length / 50));
  const dt = (a: Activity) => new Date(a.at);

  return (
    <div className="space-y-4 p-4">
      <PageHeader title="Dashboard" />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value="dashboard">
          <TabsList>
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="market" nativeButton={false} render={<Link href="/market" />}>Market Analysis</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Sel label="Date range" value={range} onChange={v => setRange(v as RangeKey)} options={RANGES.map(r => ({ value: r.key, label: r.label }))} />
          {range === "custom" && <>
            <Input aria-label="From" type="date" className={inp} value={cf} onChange={e => setCf(e.target.value)} />
            <Input aria-label="To" type="date" className={inp} value={ct} onChange={e => setCt(e.target.value)} />
          </>}
          <Button size="sm" variant="outline" onClick={share}>Share</Button>
          <Button size="sm" variant="outline" onClick={() => setEdit(e => !e)}>{edit ? "Done" : "Edit"}</Button>
        </div>
      </div>
      {edit && <div className={card + " flex flex-wrap gap-4 text-sm"}>
        {CARDS.map(([key, label]) => <label key={key} className="flex items-center gap-1.5"><Checkbox checked={show(key)} onCheckedChange={() => toggleCard(key)} />{label}</label>)}
      </div>}

      {show("kpis") && <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map(([l, v]) => <div key={l} className={card}><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1 text-2xl font-semibold">{loading ? "…" : v}</div></div>)}
      </div>}
      {show("kpis") && perDay.length > 1 && <div className={card + " h-28"}>
        <ResponsiveContainer width="100%" height="100%"><BarChart data={perDay}><XAxis dataKey="d" tick={{ fontSize: 10 }} /><Tooltip /><Bar dataKey="dials" fill="var(--primary)" /></BarChart></ResponsiveContainer>
      </div>}

      <div className="grid gap-3 lg:grid-cols-3">
        {show("sequence") && <div className={card}>
          <div className="mb-2 flex items-center justify-between"><h2 className="font-medium">Active sequence</h2><Button size="sm" onClick={run}>Run</Button></div>
          <RadioGroup value={settings.activeSequenceId ?? ""} onValueChange={v => setSettings(p => ({ ...p, activeSequenceId: String(v) }))} className="gap-1 text-sm">
            {sequences.map(s => { const st = stats?.sequences.find(x => x.id === s.id); return (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-muted">
                <RadioGroupItem value={s.id} />
                <span className="flex-1">{s.name}</span><span className="text-xs text-muted-foreground">{st?.enrolled ?? 0} enrolled{st?.due ? ` · ${st.due} due` : ""}</span>
              </label>); })}
          </RadioGroup>
        </div>}
        {show("email") && <div className={card}>
          <h2 className="mb-2 font-medium">Email account</h2>
          <div className="text-sm">{smtpReady(smtp) ? <>Sending as <b>{smtpFrom(smtp)}</b></> : <Link href="/settings#sec-mail" className="text-muted-foreground underline">SMTP not set up</Link>}</div>
          <div className="mt-2 text-sm text-muted-foreground">{k.emails} emails sent ({rangeLabel.toLowerCase()})</div>
        </div>}
        {show("followups") && <div className={card}>
          <div className="mb-2 flex items-center justify-between"><h2 className="font-medium">Follow-ups</h2><Link href="/follow-ups" className={buttonVariants({ variant: "link", size: "xs" })}>View all</Link></div>
          {!fups.length ? <div className="text-sm text-muted-foreground">No follow-ups scheduled</div> : <ul className="space-y-1 text-sm">
            {fups.map(l => { const od = l.followUpAt && new Date(l.followUpAt) < new Date(); return (
              <li key={l.id} className="flex justify-between gap-2"><Link href={`/prospecting/${l.id}`} className="truncate hover:underline">{l.company}</Link>
                <span className={od ? "text-destructive" : "text-muted-foreground"}>{l.followUpAt ? new Date(l.followUpAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : ""}</span></li>); })}
          </ul>}
        </div>}
      </div>

      {show("book") && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["Prospects", bs.prospect || 0], ["Opportunity", (bs.opportunity || 0) + (bs.qualified || 0)], ["Trial", bs.trial || 0], ["Customer", bs.customer || 0]] as const).map(([l, v]) =>
          <div key={l} className={card}><div className="text-xs text-muted-foreground">{l}</div><div className="text-xl font-semibold">{v}</div></div>)}
      </div>}

      {show("table") && <div className={card + " overflow-x-auto"}>
        <h2 className="mb-2 font-medium">Detailed view</h2>
        <Table className="text-sm">
          <TableHeader><TableRow className="text-xs">
            {["Date", "Time", "Name", "Account", "Dial", "Connected", "Disposition", "Opp", "Email"].map(h => <TableHead key={h} className="h-auto px-2 py-1 font-medium">{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {detail.slice(pg * 50, pg * 50 + 50).map(a => <TableRow key={a.id}>
              <TableCell className="px-2 py-1">{dt(a).toLocaleDateString()}</TableCell><TableCell className="px-2 py-1">{dt(a).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })}</TableCell>
              <TableCell className="px-2 py-1">{a.lead?.ownerName || "-"}</TableCell>
              <TableCell className="px-2 py-1"><Link href={`/prospecting/${a.leadId}`} className="text-primary hover:underline">{a.lead?.company || "Account"}</Link></TableCell>
              <TableCell className="px-2 py-1">{a.type === "call" ? "✓" : ""}</TableCell><TableCell className="px-2 py-1">{a.type === "call" && a.connected ? "✓" : ""}</TableCell>
              <TableCell className="px-2 py-1">{a.disposition ? DISP_LABEL[a.disposition] || a.disposition : ""}</TableCell>
              <TableCell className="px-2 py-1">{isOpp(a) ? "✓" : ""}</TableCell><TableCell className="px-2 py-1">{a.type === "email" ? "✓" : ""}</TableCell></TableRow>)}
            {!detail.length && <TableRow><TableCell colSpan={9} className="px-2 py-6 text-center text-muted-foreground">{loading ? "Loading…" : "No activity in this range"}</TableCell></TableRow>}
          </TableBody>
        </Table>
        <div className="mt-2 flex items-center justify-end gap-2 text-xs">
          <span className="text-muted-foreground">{detail.length} rows · page {pg + 1} / {pages}</span>
          <Button size="sm" variant="outline" disabled={pg === 0} onClick={() => setPg(p => p - 1)}>Prev</Button>
          <Button size="sm" variant="outline" disabled={pg + 1 >= pages} onClick={() => setPg(p => p + 1)}>Next</Button>
        </div>
      </div>}
    </div>
  );
}
