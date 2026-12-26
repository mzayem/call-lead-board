"use client";
import { useActiveSequenceId } from "@/hooks/use-active-sequence";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Phone } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, toQuery, nextDueLead, emailsSentToday } from "@/lib/client";
import { startCall } from "@/lib/call-session";
import { onChanged, useSettings, useStore, smtpReady, smtpFrom } from "@/lib/store";
import { endOfDay, startOfDay } from "@/lib/sequence";
import { displayName } from "@/lib/format";
import type { Activity, Lead } from "@/lib/types";
import { useApiData } from "@/hooks/use-api-data";
import { useNextLead } from "@/hooks/use-next-lead";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtDateTime, Sel } from "@/components/leads/util";
import { toast } from "@/components/app/toast";
import { RANGES, rangeBounds, type RangeKey } from "@/components/dashboard/range";
import { NextCall } from "@/components/dashboard/next-call";
import { TodayCard } from "@/components/dashboard/today";
import { isOpp, RecentActivity } from "@/components/dashboard/recent-activity";

type Stats = { byStage: Record<string, number>; sequences: { id: string; name: string; enrolled: number; due: number }[]; followUps: { open: number; overdue: number }; total: number; due: number };
// keys are saved in settings.hiddenCards
const CARDS = [["kpis", "Numbers"], ["book", "Pipeline"], ["followups", "Follow-ups"], ["sequence", "Active sequence"], ["email", "Email account"], ["table", "Recent activity"]] as const;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 + "%" : "0%");
const card = "rounded-card border border-border bg-card p-5 shadow-soft";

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

function dueLabel(at: string) {
  const d = new Date(at);
  if (d < new Date()) return ["Overdue", "bg-destructive/12 text-destructive"] as const;
  if (d <= endOfDay(new Date())) return ["Today", "bg-warning/12 text-warning"] as const;
  return ["Upcoming", "bg-secondary text-muted-foreground"] as const;
}

export default function DashboardPage() {
  const router = useRouter();
  const [settings, setSettings] = useSettings();
  const [sequences] = useStore("sequences");
  const [smtp] = useStore("smtp");
  const [range, setRange] = useState<RangeKey>("today");
  const [cf, setCf] = useState(""); const [ct, setCt] = useState("");
  const [rows, setRows] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [today, setToday] = useState<Activity[] | null>(null);
  const [edit, setEdit] = useState(false);
  const hidden = settings.hiddenCards || [];
  const show = (k: string) => !hidden.includes(k);

  // Show the skeleton again when the range changes.
  const rangeId = `${range}|${cf}|${ct}`;
  const [shownRange, setShownRange] = useState(rangeId);
  if (shownRange !== rangeId) { setShownRange(rangeId); setLoading(true); }

  const load = useCallback(() => fetchActivity(range, cf, ct)
    .then(setRows)
    .catch((e: Error) => { toast.error(e.message); })
    .finally(() => setLoading(false)), [range, cf, ct]);
  useEffect(() => { load(); return onChanged(load); }, [load]);
  const loadToday = useCallback(() => fetchActivity("today", "", "")
    .then(setToday)
    .catch(() => { setToday(t => t ?? []); }), []);
  useEffect(() => { loadToday(); return onChanged(loadToday); }, [loadToday]);

  const since = encodeURIComponent(startOfDay(new Date()).toISOString());
  const { data: stats } = useApiData<Stats>(`/api/leads/stats?since=${since}`);
  const { data: fups } = useApiData<{ rows: Lead[] }>(`/api/leads?${toQuery({ followUp: "has", sort: "followUpAt", dir: "asc", per: 5 })}`);
  const activeId = useActiveSequenceId();
  const next = useNextLead(activeId);

  const k = useMemo(() => ({
    dials: rows.filter(a => a.type === "call").length,
    connects: rows.filter(a => a.type === "call" && a.connected).length,
    opps: rows.filter(isOpp).length,
    emails: rows.filter(a => a.type === "email").length,
  }), [rows]);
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
    const id = activeId; if (!id) return toast.error("Choose a sequence first");
    try {
      const n = await nextDueLead(id);
      if (!n) return toast.error("Nothing due today in this sequence");
      if (n.resumed) toast.success("Resuming where you left off");
      router.push(`/prospecting/${n.id}?queue=1`);
    } catch (e) { toast.error((e as Error).message); }
  };

  const bs = stats?.byStage || {};
  const dueElsewhere = (stats?.sequences ?? []).reduce((n, s) => n + (s.id === activeId ? 0 : s.due), 0);
  // today's own numbers are in the Today card, so the strip only repeats them for other ranges
  const metrics: [string, string | number][] = [
    ...(range === "today" ? [] : [["Dials", k.dials], ["Connects", k.connects], ["Connect rate", pct(k.connects, k.dials)]] as [string, string | number][]),
    ["Opportunities created", k.opps], ["Connect to Opp rate", pct(k.opps, k.connects)], ["Emails sent", k.emails],
  ];
  const stages = [
    ["Prospects", bs.prospect || 0, "/prospecting"],
    ["Opportunity", (bs.opportunity || 0) + (bs.qualified || 0), "/opportunities"],
    ["Trial", bs.trial || 0, "/opportunities"],
    ["Customer", bs.customer || 0, "/customers"],
  ] as const;

  return (
    // columns follow the room left beside the sidebar, not the window width
    <div className="@container space-y-6 px-1 py-2 md:px-3">
      <h1 className="sr-only">Home</h1>

      <div className="grid grid-cols-1 gap-6 @[53.75rem]:grid-cols-3">
        <div className="min-w-0 @[53.75rem]:col-span-2"><NextCall next={next} dueElsewhere={dueElsewhere} onStart={run} /></div>
        <TodayCard dials={(today ?? []).filter(a => a.type === "call").length} connects={(today ?? []).filter(a => a.type === "call" && a.connected).length} due={stats?.due ?? 0} cap={settings.dailyCallCap} loading={!today} onStart={run} />
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Sel label="Date range" value={range} onChange={v => setRange(v as RangeKey)} options={RANGES.map(r => ({ value: r.key, label: r.label }))} />
          {range === "custom" && <>
            <Input aria-label="From" type="date" className="w-40" value={cf} onChange={e => setCf(e.target.value)} />
            <Input aria-label="To" type="date" className="w-40" value={ct} onChange={e => setCt(e.target.value)} />
          </>}
          <Button size="sm" variant="outline" onClick={share}>Share</Button>
          <Button size="sm" variant="outline" aria-expanded={edit} onClick={() => setEdit(e => !e)}>{edit ? "Done" : "Edit"}</Button>
        </div>
        {edit && <div className={card + " flex flex-wrap gap-4 text-sm"}>
          {CARDS.map(([key, label]) => <label key={key} className="flex items-center gap-2 max-md:min-h-11"><Checkbox checked={show(key)} onCheckedChange={() => toggleCard(key)} />{label}</label>)}
        </div>}
        {show("kpis") && <section className={card} aria-label={`Numbers, ${rangeLabel}`}>
          <h2 className="mb-4 text-base font-semibold">{rangeLabel === "Custom" ? "Custom range" : rangeLabel} in numbers</h2>
          {loading ? <Skeleton className="h-20 w-full" /> : <dl className="flex flex-wrap gap-3">
            {metrics.map(([l, v]) => <div key={l} className="flex grow basis-[calc(50%-6px)] flex-col gap-2 rounded-inner bg-muted p-4 @[32.5rem]:basis-[calc(33.333%-8px)] @[67.5rem]:basis-0">
              <dt className="order-2 text-sm text-muted-foreground">{l}</dt>
              <dd className="text-[1.75rem] leading-none font-semibold tabular-nums">{v}</dd>
            </div>)}
          </dl>}
          {!loading && perDay.length > 1 && <>
            <h3 className="mt-6 mb-3 text-sm text-muted-foreground">Dials per day</h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={perDay} margin={{ top: 4, right: 4, bottom: 0, left: -16 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="d" tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} minTickGap={12} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: "var(--accent)" }} contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12 }} />
                <Bar dataKey="dials" fill="var(--primary)" radius={[6, 6, 0, 0]} maxBarSize={56} />
              </BarChart></ResponsiveContainer>
            </div>
          </>}
        </section>}
      </div>

      {(show("book") || show("followups")) && <div className="grid grid-cols-1 gap-6 @[53.75rem]:grid-cols-2">
        {show("book") && <section className={card} aria-label="Pipeline">
          <h2 className="mb-3 text-base font-semibold">Pipeline</h2>
          {/* one funnel: each stage is a narrower step of the same shape */}
          <ol className="flex flex-col items-center gap-1">
            {stages.map(([l, v, href], i) => <li key={l} className="w-full" style={{ maxWidth: `${100 - i * 12}%` }}>
              <Link href={href} className="squash flex min-h-12 items-center justify-between gap-2 rounded-field bg-primary/10 px-4 hover:bg-primary/18">
                <span className="text-sm">{l}</span>
                <span className="flex items-center gap-1 text-base font-semibold tabular-nums">{stats ? v : "…"}<ChevronRight className="size-4 text-muted-foreground" /></span>
              </Link>
            </li>)}
          </ol>
        </section>}
        {show("followups") && <section className={card} aria-label="Follow-ups">
          <div className="mb-2 flex items-center justify-between"><h2 className="text-base font-semibold">Follow-ups</h2><Link href="/follow-ups" className={buttonVariants({ variant: "link", size: "xs" })}>View all</Link></div>
          {!fups ? <Skeleton className="h-32 w-full" /> : !fups.rows.length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No follow-ups scheduled. Set one when a carrier asks you to call back.</p>
          ) : <ul className="divide-y divide-border">
            {fups.rows.map(l => {
              const [label, tone] = dueLabel(l.followUpAt!);
              return (
                <li key={l.id} className="flex min-h-14 items-center gap-3 py-1.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/prospecting/${l.id}`} className="block truncate text-sm font-medium hover:underline">{displayName(l.company)}</Link>
                    <p className="text-xs text-muted-foreground tabular-nums">{fmtDateTime(l.followUpAt)}</p>
                  </div>
                  <span className={`rounded-[999px] px-2 py-0.5 text-xs font-medium ${tone}`}>{label}</span>
                  <Button size="sm" variant="call" disabled={!l.phone} onClick={() => startCall(l)} aria-label={`Call ${displayName(l.company)}`}><Phone />Call</Button>
                </li>
              );
            })}
          </ul>}
        </section>}
      </div>}

      {(show("sequence") || show("email")) && <div className="grid grid-cols-1 gap-6 @[53.75rem]:grid-cols-2">
        {show("sequence") && <section className={card} aria-label="Active sequence">
          <div className="mb-2 flex items-center justify-between"><h2 className="text-base font-semibold">Active sequence</h2><Button size="sm" onClick={run}>Run</Button></div>
          <RadioGroup value={activeId ?? ""} onValueChange={v => setSettings(p => ({ ...p, activeSequenceId: String(v) }))} className="gap-1 text-sm">
            {sequences.map(s => { const st = stats?.sequences.find(x => x.id === s.id); return (
              <label key={s.id} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-field px-2 hover:bg-accent has-data-checked:bg-primary/10">
                <RadioGroupItem value={s.id} />
                <span className="flex-1">{s.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{st?.enrolled ?? 0} enrolled</span>
                {!!st?.due && <span className="rounded-[999px] bg-warning/12 px-2 text-xs font-medium text-warning tabular-nums">{st.due} due</span>}
              </label>); })}
          </RadioGroup>
        </section>}
        {show("email") && <section className={card} aria-label="Email account">
          <h2 className="mb-2 text-base font-semibold">Email account</h2>
          {smtpReady(smtp) ? <>
            <p className="text-sm break-all">Sending as <b>{smtpFrom(smtp)}</b></p>
            <p className="mt-2 text-sm text-muted-foreground tabular-nums">{emailsSentToday()} of {settings.dailyEmailCap} sent today</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, settings.dailyEmailCap ? (emailsSentToday() / settings.dailyEmailCap) * 100 : 0)}%` }} /></div>
          </> : <>
            <p className="mb-3 text-sm text-muted-foreground">Connect your mail server to send sequence emails from here.</p>
            <Link href="/settings#sec-mail" className={buttonVariants()}>Set up email</Link>
          </>}
        </section>}
      </div>}

      {show("table") && <RecentActivity today={today} inRange={rows} rangeLabel={range === "today" ? null : rangeLabel} loading={loading} rangeKey={rangeId} />}
    </div>
  );
}
