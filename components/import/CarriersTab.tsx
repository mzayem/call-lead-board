"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ChevronDown, ChevronRight, AlertTriangle } from "lucide-react";
import {
  PriorityBadge,
  CopyBtn,
  callWindow,
} from "@/components/leads/lead-intel";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sel } from "@/components/leads/util";
import { MultiPick } from "@/components/leads/filters";
import { api, toQuery } from "@/lib/client";
import type { MappedCarrier } from "@/lib/fmcsa";
import { useStore, useSettings, notifyChanged } from "@/lib/store";
import { AGE_BUCKETS, EQUIP_LABEL, STATE_NAMES } from "@/lib/constants";
import { toast } from "@/components/app/toast";
import { BTS_FREIGHT, BTS_SOURCE } from "./bts";
import { SequenceModal, importTag } from "./shared";

type Row = MappedCarrier & { id?: string };
const CARGO = [
  "dry_van",
  "reefer",
  "flatbed",
  "step_deck",
  "car_hauler",
  "tanker",
  "dry_bulk",
  "box_truck",
];
const FLEET = [
  ["", "Any"],
  ["1", "<= 1"],
  ["2", "<= 2"],
  ["5", "<= 5"],
  ["10", "<= 10"],
  ["25", "<= 25"],
];
const LIMITS = ["25", "50", "100", "250", "500"];
const PITCH_LIMITS = ["25", "50", "100", "250"];
const SEGMENTS: [string, string][] = [
  ["all", "Recommended"],
  ["1", "1 New authority"],
  ["2", "2 New in field"],
  ["3", "3 Established underused"],
  ["4", "4 Larger fleets (last)"],
];
type Counts = {
  byPriority?: Record<string, number>;
  bySegment?: Record<string, number>;
  byEquipment?: Record<string, number>;
};

const pickLead = (r: Row) => {
  const { id, inAccounts, ...rest } = r;
  void id;
  void inAccounts;
  return rest;
};

function normStats(j: unknown): [string, number][] {
  const o = j as { states?: unknown; byState?: unknown } | null | undefined;
  const v = o?.states ?? o?.byState ?? j;
  let out: [string, number][] = [];
  if (Array.isArray(v))
    out = (v as unknown[]).map((x) =>
      Array.isArray(x)
        ? [String(x[0]), Number(x[1])]
        : [
            String(
              (x as Record<string, unknown>).state ??
                (x as Record<string, unknown>).key ??
                (x as Record<string, unknown>)._id ??
                "",
            ),
            Number(
              (x as Record<string, unknown>).count ??
                (x as Record<string, unknown>).n ??
                (x as Record<string, unknown>).total ??
                0,
            ),
          ],
    );
  else if (v && typeof v === "object")
    out = Object.entries(v).map(([k, n]) => [k, Number(n)]);
  return out
    .filter(([k, n]) => k && isFinite(n))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);
}

export default function CarriersTab() {
  const [settings] = useSettings();
  const [saved, setSaved] = useStore("savedFilters");
  const [recent, setRecent] = useStore("recentImports");
  // lookup
  const [dot, setDot] = useState("");
  const [results, setResults] = useState<Row[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [dupes, setDupes] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<Record<string, boolean>>({});
  // finder
  const init = {
    states: [] as string[],
    ages: [] as string[],
    fleet: "",
    cargo: [] as string[],
    mcOnly: true,
    activeOnly: true,
    hasPhone: true,
    hasEmail: false,
    forHire: true,
    interstate: false,
    limit: "100",
  };
  const [f, setF] = useState(init);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [finding, setFinding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [hotNote, setHotNote] = useState<{ tag: string; note: string } | null>(
    null,
  );
  const [seqIds, setSeqIds] = useState<string[] | null>(null);
  const [naming, setNaming] = useState(false);
  const [fName, setFName] = useState("");
  const [stats, setStats] = useState<[string, number][]>([]);
  // pitchable leads (brief) mode
  const [seg, setSeg] = useState("all");
  const [pLimit, setPLimit] = useState("100");
  const [verify, setVerify] = useState(true);
  const [live, setLive] = useState(false);
  const [mix, setMix] = useState(true);
  const [older, setOlder] = useState(false);
  const [adv, setAdv] = useState(false);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [banner, setBanner] = useState("");
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [pitched, setPitched] = useState(false);

  const [usage, setUsage] = useState<{
    carriers: { limit: number; remaining: number };
    motus: { limit: number; remaining: number };
  } | null>(null);
  const loadUsage = () =>
    api<NonNullable<typeof usage>>("/api/usage")
      .then(setUsage)
      .catch(() => {});
  useEffect(() => {
    loadUsage();
  }, []);
  const locked = usage?.carriers.remaining === 0;

  useEffect(() => {
    api("/api/census/stats")
      .then((j) => setStats(normStats(j)))
      .catch(() => {});
  }, []);

  const toggle = <K extends "states" | "ages" | "cargo">(k: K, v: string) =>
    setF((p) => ({
      ...p,
      [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v],
    }));

  async function lookup() {
    const raw = dot.trim();
    const num = raw.replace(/\D/g, "");
    if (!num) return toast.error("Enter a USDOT or MC number");
    const isMc = /^(mc|mx|ff)/i.test(raw);
    setLooking(true);
    try {
      const get = (k: "dot" | "mc") =>
        api<{ results: Row[] }>(`/api/fmcsa?${toQuery({ [k]: num })}`).then(
          (j) => j.results ?? [],
        );
      let res = await get(isMc ? "mc" : "dot");
      if (!res.length && !isMc) res = await get("mc"); // bare number: try USDOT first, then MC
      setResults(res);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLooking(false);
      loadUsage();
    }
  }
  async function addOne(r: Row, i: number) {
    try {
      const j = await api<{ duplicate?: boolean; id: string }>("/api/leads", {
        method: "POST",
        json: { ...pickLead(r), source: "fmcsa" },
      });
      if (j.duplicate) {
        setDupes((d) => ({ ...d, [i]: j.id }));
        toast.error("Already in accounts");
      } else {
        setAdded((a) => ({ ...a, [i]: true }));
        notifyChanged();
        toast.success(`Added ${r.company}`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const query = (o = f) => ({
    states: o.states,
    ages: o.ages,
    fleet: o.fleet,
    cargo: o.cargo,
    mcOnly: o.mcOnly,
    activeOnly: o.activeOnly,
    hasPhone: o.hasPhone,
    hasEmail: o.hasEmail,
    forHire: o.forHire,
    interstate: o.interstate,
    limit: o.limit,
  });
  async function find(q: Record<string, unknown> = query(), isPitch = false) {
    const t = toast.loading(
      isPitch && q.verify !== "off"
        ? "Searching and verifying carriers…"
        : "Searching carriers…",
    );
    setFinding(true);
    setHotNote(null);
    setBanner("");
    setCounts(null);
    setOpen(new Set());
    setPitched(isPitch);
    try {
      const j = await api<{
        rows: Row[];
        counts?: Counts;
        verifiedCount?: number;
        motusFailures?: number;
        motusCapped?: boolean;
        quota?: { requested: number; granted: number; remaining: number };
      }>(`/api/census?${toQuery(q)}`);
      const r = j.rows ?? [];
      setRows(r);
      setCounts(j.counts ?? null);
      if (j.motusCapped)
        toast.info(
          "Daily Motus check limit reached, so fewer leads were verified.",
        );
      if (j.quota && j.quota.remaining === 0)
        toast.info(
          `Daily fetch limit reached: got ${j.quota.granted} of ${j.quota.requested} requested.`,
        );
      if (isPitch && q.verify !== "off") {
        const unv = r.filter((x) => x.motus === "unverified").length;
        if (j.motusFailures || unv || (r.length > 0 && j.verifiedCount === 0))
          setBanner(
            `Motus could not verify ${unv || j.motusFailures || "some"} lead(s) (rate limited or unavailable). Unverified rows are marked; their MC status may be out of date. Try again later or turn off verification.`,
          );
      }
      setSel(
        new Set(r.map((x, i) => (x.inAccounts ? -1 : i)).filter((i) => i >= 0)),
      );
      t.success(`Found ${r.length} carrier(s)`);
    } catch (e) {
      const m = (e as Error).message;
      t.error(m);
      if (/429|rate|motus/i.test(m))
        setBanner(
          `Motus/FMCSA is rate limiting (${m}). Wait a minute and retry, or turn off Motus verification.`,
        );
    } finally {
      setFinding(false);
      loadUsage();
    }
  }
  function findPitch() {
    const q: Record<string, unknown> = {
      segment: seg,
      limit: pLimit,
      verify: verify ? (live ? "motus" : "fast") : "off",
      mix: mix ? 1 : 0,
      older: older ? 1 : 0,
    };
    if (f.states.length) q.states = f.states;
    if (f.cargo.length) q.cargo = f.cargo;
    if (f.hasEmail) q.hasEmail = true;
    return find(q, true);
  }
  async function hot() {
    const lpt = settings.loadsPerTruck || {};
    const ranked = Object.entries(lpt)
      .filter(([k, v]) => STATE_NAMES[k] && v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    if (!ranked.length)
      return toast.error(
        "Set loads-per-truck by state in Settings > Market first",
      );
    const states = ranked.map(([k]) => k);
    await find(
      {
        states,
        ages: ["new", "6-12"],
        fleet: 2,
        cargo: [],
        mcOnly: true,
        activeOnly: true,
        hasPhone: true,
        forHire: true,
        limit: 100,
      },
      false,
    );
    const d = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    setHotNote({
      tag: `Hot · ${d}`,
      note: `Hot lead: young authority (under 12 mo), 1-2 trucks, MC authority with phone, based in high loads-per-truck state (${ranked.map(([k, v]) => `${k} ${v}`).join(", ")}).`,
    });
  }

  const fresh = useMemo(
    () => (rows ?? []).map((r, i) => ({ r, i })).filter((x) => !x.r.inAccounts),
    [rows],
  );
  const skipped = (rows?.length ?? 0) - fresh.length;
  const chosen = fresh.filter((x) => sel.has(x.i));

  async function importSel() {
    if (!chosen.length) return;
    setImporting(true);
    const t = toast.loading(`Adding ${chosen.length} to accounts…`);
    const tag = importTag(settings.timezone);
    try {
      const leads = chosen.map((x) => {
        const { motus, ...rest } = pickLead(x.r);
        void motus;
        const tg = x.r.segment ? [`Seg ${x.r.segment}`] : [];
        return {
          ...rest,
          ...(tg.length ? { tags: tg } : {}),
          ...(hotNote ? { note: hotNote.note } : {}),
        };
      });
      const tags = hotNote ? hotNote.tag : tag;
      const j = await api<{
        created: number;
        skipped: number;
        invalid: number;
        ids: string[];
      }>("/api/leads/import", {
        method: "POST",
        json: { leads, tag: tags, source: "census" },
      });
      setRecent((p) => [
        ...p,
        { tag: tags, at: new Date().toISOString(), count: j.created },
      ]);
      notifyChanged();
      t.success(
        `Added ${j.created}, skipped ${j.skipped} duplicates${j.invalid ? `, ${j.invalid} invalid` : ""}`,
      );
      setRows(null);
      setSel(new Set());
      setHotNote(null);
      setCounts(null);
      setBanner("");
      if (settings.askSequenceAfterImport && j.ids?.length) setSeqIds(j.ids);
    } catch (e) {
      t.error((e as Error).message);
    } finally {
      setImporting(false);
    }
  }

  const scope = saved.filter((s) => s.scope === "import");
  function saveFilter() {
    setFName("");
    setNaming(true);
  }
  function commitSave() {
    const nm = fName;
    setNaming(false);
    if (!nm.trim()) return;
    setSaved((p) => [
      ...p.filter((s) => !(s.scope === "import" && s.name === nm.trim())),
      { name: nm.trim(), scope: "import", query: JSON.stringify(f) },
    ]);
    toast.success("Filter saved");
  }
  const mx = BTS_FREIGHT[0]?.[1] || 1;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="space-y-4 min-w-0">
        {usage && (
          <p
            role="status"
            className={`rounded-lg border p-3 text-sm ${locked ? "border-destructive text-destructive" : "border-border text-muted-foreground"}`}
          >
            {locked ? "Fetching is locked until midnight US Eastern. " : ""}
            Left today: {usage.carriers.remaining.toLocaleString()} of{" "}
            {usage.carriers.limit.toLocaleString()} carriers,{" "}
            {usage.motus.remaining.toLocaleString()} of{" "}
            {usage.motus.limit.toLocaleString()} Motus checks.{" "}
            <Link href="/settings#sec-usage" className="underline">
              Change limits
            </Link>
          </p>
        )}

        <section className="rounded-lg border border-border bg-card p-4 space-y-3">
          <h2 className="font-semibold">Individual carrier lookup</h2>
          <form
            className="flex flex-wrap gap-2 items-end"
            onSubmit={(e) => {
              e.preventDefault();
              lookup();
            }}
          >
            <div className="grid gap-1">
              <Label className="text-xs text-muted-foreground">
                USDOT or MC number
              </Label>
              <Input
                className="h-7 w-64 text-xs"
                placeholder="e.g. 1234567 or MC 123456"
                value={dot}
                onChange={(e) => setDot(e.target.value)}
              />
            </div>
            <Button size="sm" type="submit" loading={looking} disabled={locked}>
              {looking ? "Looking up..." : "Look up"}
            </Button>
          </form>
          {results &&
            (results.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No carriers found.
              </p>
            ) : (
              <div className="grid gap-2 md:grid-cols-2">
                {results.map((r, i) => (
                  <div
                    key={i}
                    className="rounded-md border border-border p-3 text-sm space-y-1"
                  >
                    <div className="font-medium">{r.company}</div>
                    <div className="text-muted-foreground">
                      DOT {r.dotNumber ?? "-"} · MC {r.mcNumber ?? "-"} ·{" "}
                      {[r.city, r.state].filter(Boolean).join(", ")}
                    </div>
                    <div className="text-muted-foreground">
                      {r.phone ?? "no phone"} · {r.trucks ?? "?"} trucks ·{" "}
                      {r.authorityStatus ?? ""}
                    </div>
                    {dupes[i] ? (
                      <Button
                        variant="link"
                        size="xs"
                        className="h-auto px-0"
                        nativeButton={false}
                        render={<Link href={`/prospecting/${dupes[i]}`} />}
                      >
                        Already in accounts - open
                      </Button>
                    ) : added[i] ? (
                      <Badge>Added</Badge>
                    ) : (
                      <Button size="sm" onClick={() => addOne(r, i)}>
                        Add
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            ))}
        </section>

        <section className="rounded-lg border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="font-semibold">Pitchable leads</h2>
            <div className="flex gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setF(init);
                  setRows(null);
                  setHotNote(null);
                  setCounts(null);
                  setBanner("");
                }}
              >
                Reset
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-3 items-end text-sm">
            <div className="grid gap-1">
              <Label className="text-xs text-muted-foreground">Segment</Label>
              <Sel
                label="Segment"
                value={seg}
                onChange={setSeg}
                options={SEGMENTS.map(([v, l]) => ({ value: v, label: l }))}
              />
            </div>
            <div className="grid gap-1">
              <Label className="text-xs text-muted-foreground">How many</Label>
              <Sel
                label="How many"
                value={pLimit}
                onChange={setPLimit}
                options={PITCH_LIMITS.map((l) => ({ value: l, label: l }))}
              />
            </div>
            <label className="flex items-center gap-2">
              <Switch
                checked={older}
                onCheckedChange={setOlder}
                disabled={seg !== "all"}
                aria-label="Include older potential leads"
              />
              Include older potential leads
            </label>
            <label className="flex items-center gap-2">
              <Switch
                checked={verify}
                onCheckedChange={setVerify}
                aria-label="Verify authority"
              />
              Verify authority{" "}
              <span className="text-xs text-muted-foreground">
                (fast, FMCSA daily data)
              </span>
            </label>
            {verify && (
              <label className="flex items-center gap-2">
                <Switch
                  checked={live}
                  onCheckedChange={setLive}
                  aria-label="Live Motus check"
                />
                Live Motus check{" "}
                <span className="text-xs text-muted-foreground">
                  (slow, also checks out-of-service)
                </span>
              </label>
            )}
            <label className="flex items-center gap-2">
              <Switch
                checked={mix}
                onCheckedChange={setMix}
                aria-label="Balance equipment mix"
              />
              Balance equipment mix
            </label>
            <Button
              size="sm"
              onClick={findPitch}
              disabled={
                finding ||
                locked ||
                (verify && live && usage?.motus.remaining === 0)
              }
            >
              {finding
                ? verify
                  ? "Searching and verifying..."
                  : "Searching..."
                : "Find pitchable leads"}
            </Button>
          </div>
          <div>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 px-1"
              aria-expanded={adv}
              onClick={() => setAdv((v) => !v)}
            >
              {adv ? <ChevronDown /> : <ChevronRight />}Advanced filters
            </Button>
            {adv && (
              <div className="mt-2 space-y-3 rounded-md border border-border p-3">
                <p className="text-xs text-muted-foreground">
                  State, equipment and email apply to Find pitchable leads too.
                  The full set below runs the old carrier search (&ldquo;Search
                  with these filters&rdquo;).
                </p>
                <div className="flex items-center gap-2 flex-wrap">
                  {scope.length > 0 && (
                    <Sel
                      label="Saved filters"
                      value=""
                      onChange={(v) => {
                        const s = scope.find((x) => x.name === v);
                        if (s)
                          try {
                            setF({ ...init, ...JSON.parse(s.query) });
                          } catch {}
                      }}
                      options={[
                        { value: "", label: "Saved filters..." },
                        ...scope.map((s) => ({ value: s.name, label: s.name })),
                      ]}
                    />
                  )}
                  <Button variant="outline" size="sm" onClick={saveFilter}>
                    Save this filter
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={hot}
                    disabled={finding || locked}
                  >
                    Hot leads
                  </Button>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="grid content-start gap-1">
                    <Label className="text-xs text-muted-foreground">
                      State (multi)
                    </Label>
                    <div>
                      <MultiPick
                        label="State"
                        searchable
                        options={Object.entries(STATE_NAMES).map(([k, n]) => ({
                          v: k,
                          l: `${k} - ${n}`,
                        }))}
                        value={f.states}
                        onChange={(v) => setF((p) => ({ ...p, states: v }))}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs text-muted-foreground">
                      Authority age
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {AGE_BUCKETS.map((b) => (
                        <Chip
                          key={b.key}
                          active={f.ages.includes(b.key)}
                          onClick={() => toggle("ages", b.key)}
                        >
                          {b.label}
                        </Chip>
                      ))}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Equipment / industry
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {CARGO.map((c) => (
                        <Chip
                          key={c}
                          active={f.cargo.includes(c)}
                          onClick={() => toggle("cargo", c)}
                        >
                          {EQUIP_LABEL[c]}
                        </Chip>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-2 items-center text-sm">
                  <label className="flex items-center gap-1">
                    Fleet size{" "}
                    <Sel
                      label="Fleet size"
                      value={f.fleet}
                      onChange={(v) => setF((p) => ({ ...p, fleet: v }))}
                      options={FLEET.map(([v, l]) => ({ value: v, label: l }))}
                    />
                  </label>
                  {(
                    [
                      "mcOnly",
                      "activeOnly",
                      "hasPhone",
                      "hasEmail",
                      "forHire",
                      "interstate",
                    ] as const
                  ).map((k) => (
                    <label key={k} className="flex items-center gap-1">
                      <Checkbox
                        checked={f[k]}
                        onCheckedChange={(c) =>
                          setF((p) => ({ ...p, [k]: !!c }))
                        }
                      />
                      {
                        {
                          mcOnly: "MC only",
                          activeOnly: "Active only",
                          hasPhone: "Has phone",
                          hasEmail: "Has email",
                          forHire: "For-hire",
                          interstate: "Interstate",
                        }[k]
                      }
                    </label>
                  ))}
                  <label className="flex items-center gap-1">
                    How many{" "}
                    <Sel
                      label="How many (manual)"
                      value={f.limit}
                      onChange={(v) => setF((p) => ({ ...p, limit: v }))}
                      options={LIMITS.map((l) => ({ value: l, label: l }))}
                    />
                  </label>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => find(query(), false)}
                    disabled={finding || locked}
                  >
                    {finding ? "Searching..." : "Search with these filters"}
                  </Button>
                </div>
              </div>
            )}
          </div>
          {banner && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive bg-destructive/10 p-2 text-sm text-destructive"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {banner}
            </div>
          )}
          {counts && <CountChips c={counts} />}

          {rows && (
            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2 text-sm">
                <span>
                  {rows.length} found ·{" "}
                  <span className="text-muted-foreground">
                    {skipped} already in accounts (skipped)
                  </span>
                  {hotNote && (
                    <span className="text-primary"> · tag {hotNote.tag}</span>
                  )}
                </span>
                <Button
                  size="sm"
                  onClick={importSel}
                  disabled={importing || !chosen.length}
                >
                  {importing ? "Adding..." : `Add ${chosen.length} to accounts`}
                </Button>
              </div>
              <div className="overflow-auto max-h-120 rounded-md border border-border">
                <Table className="text-sm">
                  <TableHeader className="sticky top-0 bg-card text-xs">
                    <TableRow>
                      <TableHead className="h-auto w-8 p-2">
                        <Checkbox
                          aria-label="Select all"
                          checked={
                            chosen.length === fresh.length && fresh.length > 0
                          }
                          onCheckedChange={(c) =>
                            setSel(
                              c ? new Set(fresh.map((x) => x.i)) : new Set(),
                            )
                          }
                        />
                      </TableHead>
                      {(pitched
                        ? [
                            "",
                            "Priority",
                            "Score",
                            "Lead type",
                            "Company",
                            "Owner",
                            "Phone",
                            "Email",
                            "State",
                            "Trucks",
                            "Equipment",
                            "Hauling",
                            "Authority since",
                            "Watch-outs",
                            "Call window (PK)",
                          ]
                        : [
                            "Company",
                            "Owner",
                            "Phone",
                            "State",
                            "Trucks",
                            "DOT",
                            "MC",
                            "Authority",
                          ]
                      ).map((h, k) => (
                        <TableHead
                          key={h + k}
                          className="h-auto p-2 whitespace-nowrap"
                        >
                          {h}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r, i) =>
                      pitched ? (
                        <PitchRow
                          key={i}
                          r={r}
                          i={i}
                          sel={sel}
                          setSel={setSel}
                          open={open}
                          setOpen={setOpen}
                        />
                      ) : (
                        <TableRow
                          key={i}
                          className={`border-t border-border ${r.inAccounts ? "opacity-50" : ""}`}
                        >
                          <TableCell className="p-2">
                            <Checkbox
                              aria-label={`Select ${r.company}`}
                              disabled={!!r.inAccounts}
                              checked={sel.has(i)}
                              onCheckedChange={() =>
                                setSel((p) => {
                                  const n = new Set(p);
                                  n.has(i) ? n.delete(i) : n.add(i);
                                  return n;
                                })
                              }
                            />
                          </TableCell>
                          <TableCell className="p-2">
                            {r.company}
                            {r.inAccounts && (
                              <span className="ml-1 text-xs text-muted-foreground">
                                (in accounts)
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="p-2">
                            {r.ownerName ?? ""}
                          </TableCell>
                          <TableCell className="p-2">{r.phone ?? ""}</TableCell>
                          <TableCell className="p-2">{r.state ?? ""}</TableCell>
                          <TableCell className="p-2">
                            {r.trucks ?? ""}
                          </TableCell>
                          <TableCell className="p-2">
                            {r.dotNumber ?? ""}
                          </TableCell>
                          <TableCell className="p-2">
                            {r.mcNumber ?? ""}
                          </TableCell>
                          <TableCell className="p-2">
                            {r.authorityDate
                              ? String(r.authorityDate).slice(0, 10)
                              : ""}
                          </TableCell>
                        </TableRow>
                      ),
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </section>

        {recent.length > 0 && (
          <section className="rounded-lg border border-border bg-card p-4">
            <h2 className="font-semibold mb-2">Recent imports</h2>
            <div className="flex flex-wrap gap-2">
              {[...recent]
                .reverse()
                .slice(0, 10)
                .map((r, i) => (
                  <Badge
                    key={i}
                    variant="outline"
                    render={
                      <Link
                        href={`/prospecting?tag=${encodeURIComponent(r.tag)}`}
                      />
                    }
                  >
                    {r.tag} · {r.count}
                  </Badge>
                ))}
            </div>
          </section>
        )}
      </div>

      <aside className="space-y-4">
        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="font-semibold mb-2 text-sm">
            Most carriers based here
          </h2>
          {stats.length === 0 ? (
            <p className="text-xs text-muted-foreground">No data yet.</p>
          ) : (
            <ol className="space-y-1 text-sm">
              {stats.map(([s, n]) => (
                <li key={s} className="flex justify-between">
                  <span>{STATE_NAMES[s] ?? s}</span>
                  <span className="text-muted-foreground">
                    {n.toLocaleString()}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="font-semibold mb-2 text-sm">
            Most freight from shippers
          </h2>
          <ol className="space-y-1 text-sm">
            {BTS_FREIGHT.slice(0, 15).map(([s, b]) => (
              <li key={s}>
                <div className="flex justify-between">
                  <span>{STATE_NAMES[s] ?? s}</span>
                  <span className="text-muted-foreground">${b}B</span>
                </div>
                <Progress
                  value={(b / mx) * 100}
                  className="gap-0 **:data-[slot=progress-track]:h-1"
                />
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[11px] text-muted-foreground">{BTS_SOURCE}</p>
        </section>
      </aside>
      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              commitSave();
            }}
          >
            <DialogHeader>
              <DialogTitle>Name this filter</DialogTitle>
            </DialogHeader>
            <Input
              autoFocus
              aria-label="Filter name"
              value={fName}
              onChange={(e) => setFName(e.target.value)}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNaming(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!fName.trim()}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {seqIds && <SequenceModal ids={seqIds} onClose={() => setSeqIds(null)} />}
    </div>
  );
}

function CountChips({ c }: { c: Counts }) {
  const grp = (
    title: string,
    o?: Record<string, number>,
    fmt: (k: string) => string = (k) => k,
  ) => {
    const e = Object.entries(o ?? {}).filter(([, n]) => n > 0);
    if (!e.length) return null;
    return (
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-xs text-muted-foreground">{title}</span>
        {e.map(([k, n]) => (
          <Badge key={k} variant="secondary" className="text-[11px]">
            {fmt(k)} · {n}
          </Badge>
        ))}
      </div>
    );
  };
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {grp(
        "Priority",
        c.byPriority,
        (k) =>
          (
            ({ P1: "P1 Hot", P2: "P2 Warm", P3: "P3 Cold" }) as Record<
              string,
              string
            >
          )[k] ?? k,
      )}
      {grp("Segment", c.bySegment, (k) => `Seg ${k}`)}
      {grp("Equipment", c.byEquipment, (k) => EQUIP_LABEL[k] ?? k)}
    </div>
  );
}

function PitchRow({
  r,
  i,
  sel,
  setSel,
  open,
  setOpen,
}: {
  r: Row;
  i: number;
  sel: Set<number>;
  setSel: React.Dispatch<React.SetStateAction<Set<number>>>;
  open: Set<number>;
  setOpen: React.Dispatch<React.SetStateAction<Set<number>>>;
}) {
  const isOpen = open.has(i);
  const eq = (Array.isArray(r.equipment) ? r.equipment : [])
    .map((e: string) => EQUIP_LABEL[e] ?? e)
    .join(", ");
  const win = callWindow({
    state: r.state ?? null,
    city: r.city ?? null,
    timezone: r.timezone ?? null,
  });
  const toggleOpen = () =>
    setOpen((p) => {
      const n = new Set(p);
      n.has(i) ? n.delete(i) : n.add(i);
      return n;
    });
  return (
    <>
      <TableRow
        className={`border-t border-border align-top ${r.inAccounts ? "opacity-50" : ""}`}
      >
        <TableCell className="p-2">
          <Checkbox
            aria-label={`Select ${r.company}`}
            disabled={!!r.inAccounts}
            checked={sel.has(i)}
            onCheckedChange={() =>
              setSel((p) => {
                const n = new Set(p);
                n.has(i) ? n.delete(i) : n.add(i);
                return n;
              })
            }
          />
        </TableCell>
        <TableCell className="p-1">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={isOpen ? "Hide opener" : "Show opener"}
            aria-expanded={isOpen}
            onClick={toggleOpen}
          >
            {isOpen ? <ChevronDown /> : <ChevronRight />}
          </Button>
        </TableCell>
        <TableCell className="p-2">
          <PriorityBadge p={r.priority} />
        </TableCell>
        <TableCell className="p-2 tabular-nums">{r.score ?? ""}</TableCell>
        <TableCell className="p-2 min-w-40">{r.leadType ?? ""}</TableCell>
        <TableCell className="p-2 min-w-40">
          {r.company}
          {r.inAccounts && (
            <span className="ml-1 text-xs text-muted-foreground">
              (in accounts)
            </span>
          )}
          {r.motus === "unverified" && (
            <Badge
              variant="outline"
              className="ml-1 text-[10px] border-destructive text-destructive"
            >
              Unverified
            </Badge>
          )}
          {r.motus === "verified" && (
            <Badge variant="outline" className="ml-1 text-[10px]">
              Motus ok
            </Badge>
          )}
        </TableCell>
        <TableCell className="p-2 min-w-32">{r.ownerName ?? ""}</TableCell>
        <TableCell className="p-2 whitespace-nowrap">{r.phone ?? ""}</TableCell>
        <TableCell className="p-2">{r.email ?? ""}</TableCell>
        <TableCell className="p-2">{r.state ?? ""}</TableCell>
        <TableCell className="p-2">{r.trucks ?? ""}</TableCell>
        <TableCell className="p-2 min-w-24">{eq}</TableCell>
        <TableCell className="p-2 min-w-40">{r.hauling ?? ""}</TableCell>
        <TableCell className="p-2 whitespace-nowrap">
          {r.authorityDate ? String(r.authorityDate).slice(0, 10) : ""}
        </TableCell>
        <TableCell className="p-2 min-w-40 text-xs text-muted-foreground">
          {r.watchOuts ?? ""}
        </TableCell>
        <TableCell className="p-2 whitespace-nowrap text-xs">{win}</TableCell>
      </TableRow>
      {isOpen && (
        <TableRow className="bg-muted/30">
          <TableCell colSpan={16} className="whitespace-normal p-3">
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase text-muted-foreground">
                  Opener
                  {r.opener && <CopyBtn text={r.opener} label="Copy opener" />}
                </div>
                <p className="text-sm leading-relaxed">
                  {r.opener || "No opener generated."}
                </p>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase text-muted-foreground">
                  Talking point
                  {r.talkingPoint && (
                    <CopyBtn text={r.talkingPoint} label="Copy" />
                  )}
                </div>
                <p className="text-sm leading-relaxed">
                  {r.talkingPoint || "-"}
                </p>
              </div>
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
