"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSettings, useStore } from "@/lib/store";
import { STATE_NAMES, STATE_TZ } from "@/lib/constants";
import { toast } from "@/components/app/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { REGION_OF, REGION_LABEL } from "./regions";
import { FreightTrend } from "./freight-trend";
import { FREIGHT, FREIGHT_SOURCE } from "./freight";
import { CENTROIDS, haversineMiles } from "./centroids";
import { TileMap, TZ_COLOR } from "./tile-map";
import { useNow } from "@/hooks/use-now";

type Equip = "van" | "reefer" | "flatbed";
type Area = { value: number | null; prev: number | null; period?: string };
const EQ_LABEL: Record<Equip, string> = {
  van: "Van",
  reefer: "Reefer",
  flatbed: "Flatbed",
};
const STATES = Object.keys(STATE_NAMES);
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return typeof n === "number" && isFinite(n) ? n : null;
};

function parseCounts(j: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!j || typeof j !== "object") return out;
  const o = j as Record<string, unknown>;
  const src = o.byState ?? o.states ?? o.counts ?? o.stats ?? o;
  if (Array.isArray(src)) {
    for (const r of src) {
      const x = r as Record<string, unknown>;
      const s = String(x.state ?? x.code ?? x.st ?? "").toUpperCase();
      const n = num(x.count ?? x.n ?? x.total);
      if (s && n != null) out[s] = n;
    }
  } else if (src && typeof src === "object") {
    for (const [k, v] of Object.entries(src)) {
      const n = num(v);
      if (n != null && k.length === 2) out[k.toUpperCase()] = n;
    }
  }
  return out;
}
function parseDiesel(j: unknown): Record<string, Area> {
  const out: Record<string, Area> = {};
  const areas = (j as { areas?: unknown } | null)?.areas;
  if (Array.isArray(areas)) {
    for (const v of areas as Record<string, unknown>[])
      if (v && typeof v.area === "string")
        out[v.area] = {
          value: num(v.latest),
          prev: num(v.previous),
          period: typeof v.period === "string" ? v.period : undefined,
        };
  }
  return out;
}
const fmt = (n: number | null | undefined, d = 2) =>
  n == null ? "—" : n.toFixed(d);

function Card({
  id,
  title,
  children,
  right,
}: {
  id?: string;
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="rounded-lg border border-border bg-card p-4 scroll-mt-20"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

const toState = (v: string) => {
  const q = v.trim();
  const up = q.toUpperCase();
  if (STATE_NAMES[up]) return up;
  return (
    STATES.find((s) => STATE_NAMES[s].toLowerCase() === q.toLowerCase()) ?? q
  );
};

function StateInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <Input
      aria-label={label}
      list="mk-states"
      value={value}
      onChange={(e) => onChange(toState(e.target.value))}
      placeholder="State"
    />
  );
}

const rateInputs = (s: {
  van: number | null;
  reefer: number | null;
  flatbed: number | null;
  asOf?: string | null;
}) => ({
  van: s.van?.toString() ?? "",
  reefer: s.reefer?.toString() ?? "",
  flatbed: s.flatbed?.toString() ?? "",
  asOf: s.asOf ?? "",
});

function Clocks() {
  const now = useNow(1000);
  const zones: [string, string][] = [
    ["ET", "America/New_York"],
    ["CT", "America/Chicago"],
    ["MT", "America/Denver"],
    ["PT", "America/Los_Angeles"],
  ];
  return (
    <div className="flex flex-wrap gap-2 text-xs">
      {zones.map(([l, z]) => (
        <div key={l} className="rounded border border-border px-2 py-1">
          <span className="text-muted-foreground">{l}</span>{" "}
          <span className="tabular-nums">
            {now
              ? now.toLocaleTimeString("en-US", {
                  timeZone: z,
                  hour: "numeric",
                  minute: "2-digit",
                  second: "2-digit",
                })
              : "--:--"}
          </span>
        </div>
      ))}
    </div>
  );
}

export function MarketClient() {
  const [settings, setSettings] = useSettings();
  const [lanes, setLanes] = useStore("lanes");
  const [equip, setEquip] = useState<Equip>("van");
  const [diesel, setDiesel] = useState<Record<string, Area>>({});
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [checkedAt] = useState(() => new Date().toLocaleString());
  const [sel, setSel] = useState<string | null>(null);
  const [colorBy, setColorBy] = useState<"tz" | "heat">("tz");
  const [search, setSearch] = useState("");
  const [section, setSection] = useState("");
  // the inputs start from the saved rates and reset when those change
  const [rates, setRates] = useState(() => rateInputs(settings.spotRates));
  const [savedRates, setSavedRates] = useState(settings.spotRates);
  if (savedRates !== settings.spotRates) {
    setSavedRates(settings.spotRates);
    setRates(rateInputs(settings.spotRates));
  }
  const [laneFrom, setLaneFrom] = useState("TX");
  const [laneTo, setLaneTo] = useState("FL");
  const [mpg, setMpg] = useState(6.5);
  const [tank, setTank] = useState(150);
  const [start, setStart] = useState("TX");
  const [end, setEnd] = useState("IL");
  const [stops, setStops] = useState<string[]>([]);

  useEffect(() => {
    let dead = false;
    fetch("/api/market/diesel")
      .then((r) => r.json())
      .then((j) => {
        if (dead) return;
        setDiesel(parseDiesel(j));
        setConfigured(!!j?.configured);
      })
      .catch(() => {
        if (!dead) setConfigured(false);
      });
    fetch("/api/census/stats")
      .then((r) => r.json())
      .then((j) => {
        if (!dead) setCounts(parseCounts(j));
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, []);

  const dieselFor = (st?: string | null): number | null => {
    const region = st ? REGION_OF[st] : undefined;
    return (
      (region ? diesel[region]?.value : null) ??
      diesel.NUS?.value ??
      settings.manualDiesel ??
      null
    );
  };
  const national = diesel.NUS?.value ?? settings.manualDiesel ?? null;
  const loads = settings.loadsPerTruck ?? {};
  const spot = settings.spotRates[equip];

  const ranked = useMemo(
    () =>
      Object.entries(loads)
        .filter(([, v]) => typeof v === "number" && v > 0)
        .sort((a, b) => b[1] - a[1]),
    [loads],
  );
  const k = Math.min(8, Math.floor(ranked.length / 2));
  const easyList = ranked.slice(0, k),
    toughList = ranked.slice(ranked.length - k);
  const easy = useMemo(() => new Set(easyList.map(([s]) => s)), [easyList]);
  const tough = new Set(toughList.map(([s]) => s));
  const topCarriers = useMemo(
    () =>
      Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10),
    [counts],
  );
  const topFreight = useMemo(
    () =>
      Object.entries(FREIGHT)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10),
    [],
  );

  const suggestions = useMemo(() => {
    const origins = topCarriers.slice(0, 6).map(([s]) => s);
    const out: { from: string; to: string; miles: number }[] = [];
    for (const f of origins)
      for (const [t] of easyList) {
        if (f === t) continue;
        const miles = Math.round(haversineMiles(f, t) * 1.2);
        if (miles >= 250 && miles <= 1400) out.push({ from: f, to: t, miles });
      }
    return out
      .sort((a, b) => (loads[b.to] ?? 0) - (loads[a.to] ?? 0))
      .slice(0, 8);
  }, [topCarriers, easyList, loads]);

  const verdict = (to: string) => {
    if (easy.has(to)) return "Go";
    if (tough.has(to)) return "Skip";
    return "Okay";
  };
  const addLane = (from: string, to: string) => {
    if (
      lanes.some((l) => l.from === from && l.to === to && l.equipment === equip)
    ) {
      toast.success("Lane already saved");
      return;
    }
    setLanes((p) => [
      ...p,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        from,
        to,
        equipment: equip,
      },
    ]);
    toast.success(`Saved ${from} → ${to}`);
  };

  const saveRates = () => {
    const p = (s: string) => {
      const n = parseFloat(s);
      return isFinite(n) && n > 0 ? n : null;
    };
    setSettings((prev) => ({
      ...prev,
      spotRates: {
        van: p(rates.van),
        reefer: p(rates.reefer),
        flatbed: p(rates.flatbed),
        asOf: rates.asOf || new Date().toISOString().slice(0, 10),
      },
    }));
    toast.success("Spot rates saved");
  };

  const highlight = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return null;
    return new Set(
      STATES.filter(
        (s) =>
          s.toLowerCase() === q || STATE_NAMES[s].toLowerCase().includes(q),
      ),
    );
  }, [search]);

  // trip
  const route = [start, ...stops, end];
  const miles = Math.round(
    route.slice(1).reduce((a, s, i) => a + haversineMiles(route[i], s), 0) *
      1.2,
  );
  const tripDiesel = dieselFor(start);
  const fuelCost =
    tripDiesel != null && mpg > 0 ? (miles / mpg) * tripDiesel : null;
  const estRate = spot != null ? miles * spot : null;
  const refPrice = dieselFor(sel) ?? national;
  const scrollTo = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex items-center gap-1 border-b border-border text-sm">
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href="/dashboard" />}
          className="text-muted-foreground"
        >
          Dashboard
        </Button>
        <span className="border-b-2 border-primary px-3 py-2 font-medium">
          Market Analysis
        </span>
      </div>
      <datalist id="mk-states">
        {STATES.map((s) => (
          <option key={s} value={s}>
            {STATE_NAMES[s]}
          </option>
        ))}
      </datalist>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ToggleGroup
          variant="outline"
          size="sm"
          aria-label="Equipment"
          value={[equip]}
          onValueChange={(v) => {
            if (v[0]) setEquip(v[0] as Equip);
          }}
        >
          {(Object.keys(EQ_LABEL) as Equip[]).map((e) => (
            <ToggleGroupItem key={e} value={e}>
              {EQ_LABEL[e]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Tabs
          value={section}
          onValueChange={(v) => setSection(String(v))}
          aria-label="Sections"
        >
          <TabsList>
            {[
              ["Find carriers", "mk-carriers"],
              ["This week", "mk-week"],
              ["Your lanes", "mk-lanes"],
              ["Map", "mk-map"],
            ].map(([l, id]) => (
              <TabsTrigger key={id} value={id} onClick={() => scrollTo(id)}>
                {l}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <Card
        title="Rates"
        right={
          <span className="text-xs text-muted-foreground">
            {configured === false
              ? "No EIA key: using manual diesel"
              : diesel.NUS?.period
                ? `Diesel as of ${diesel.NUS.period}`
                : ""}
          </span>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border border-border p-3">
            <div className="text-xs text-muted-foreground">
              Diesel (U.S.) $/gal
            </div>
            <div className="text-2xl font-semibold tabular-nums">
              {fmt(national)}
            </div>
            {diesel.NUS?.value != null && diesel.NUS.prev != null
              ? (() => {
                  const d = diesel.NUS.value - diesel.NUS.prev;
                  return (
                    <div
                      className={`text-xs ${d > 0 ? "text-destructive" : "text-muted-foreground"}`}
                    >
                      {d >= 0 ? "+" : ""}
                      {d.toFixed(3)} WoW
                    </div>
                  );
                })()
              : null}
            {configured === false && (
              <Input
                aria-label="Manual diesel"
                type="number"
                step="0.01"
                className="mt-2"
                placeholder="Manual $/gal"
                defaultValue={settings.manualDiesel ?? ""}
                onBlur={(e) => {
                  const n = parseFloat(e.target.value);
                  setSettings((p) => ({
                    ...p,
                    manualDiesel: isFinite(n) ? n : null,
                  }));
                }}
              />
            )}
          </div>
          {(Object.keys(EQ_LABEL) as Equip[]).map((e) => (
            <div key={e} className="rounded-md border border-border p-3">
              <label
                className="text-xs text-muted-foreground"
                htmlFor={`rate-${e}`}
              >
                {EQ_LABEL[e]} spot $/mi
              </label>
              <Input
                id={`rate-${e}`}
                type="number"
                step="0.01"
                className="mt-1"
                value={rates[e]}
                onChange={(ev) =>
                  setRates((r) => ({ ...r, [e]: ev.target.value }))
                }
                placeholder="e.g. 2.15"
              />
            </div>
          ))}
        </div>
        <div className="mt-3">
          <FreightTrend />
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div>
            <label
              className="text-xs text-muted-foreground"
              htmlFor="rate-asof"
            >
              As of
            </label>
            <Input
              id="rate-asof"
              type="date"
              value={rates.asOf}
              onChange={(e) =>
                setRates((r) => ({ ...r, asOf: e.target.value }))
              }
            />
          </div>
          <Button size="sm" onClick={saveRates}>
            Save spot rates
          </Button>
          {settings.spotRates.asOf && (
            <span className="text-xs text-muted-foreground">
              Saved as of {settings.spotRates.asOf}
            </span>
          )}
        </div>
      </Card>

      <div id="mk-carriers" className="grid gap-4 md:grid-cols-2 scroll-mt-20">
        <Card title="Best states: most carriers">
          {topCarriers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No carrier stats yet.
            </p>
          ) : (
            <ol className="space-y-1 text-sm">
              {topCarriers.map(([s, n], i) => (
                <li key={s} className="flex justify-between">
                  <span>
                    {i + 1}. {STATE_NAMES[s] ?? s}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {n.toLocaleString()}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card title="Best states: most freight">
          <ol className="space-y-1 text-sm">
            {topFreight.map(([s, n], i) => (
              <li key={s} className="flex justify-between">
                <span>
                  {i + 1}. {STATE_NAMES[s]}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {n.toLocaleString()} Mt
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted-foreground">{FREIGHT_SOURCE}</p>
        </Card>
      </div>

      <Card id="mk-week" title="This week: loads per truck by state">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1 text-xs font-medium">
              Best to deliver into (EASY)
            </div>
            {easyList.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Enter loads-per-truck below (at least 2 states).
              </p>
            ) : (
              <ul className="space-y-1 text-sm">
                {easyList.map(([s, v]) => (
                  <li key={s} className="flex justify-between">
                    <span>✓ {STATE_NAMES[s]}</span>
                    <span className="tabular-nums">{v}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <div className="mb-1 text-xs font-medium">Tougher (TOUGHER)</div>
            <ul className="space-y-1 text-sm">
              {toughList
                .slice()
                .reverse()
                .map(([s, v]) => (
                  <li key={s} className="flex justify-between">
                    <span>{STATE_NAMES[s]}</span>
                    <span className="tabular-nums">{v}</span>
                  </li>
                ))}
            </ul>
          </div>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-sm">
            Edit loads per truck
          </summary>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
            {STATES.map((s) => (
              <label key={s} className="text-xs">
                <span className="text-muted-foreground">{s}</span>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  defaultValue={loads[s] ?? ""}
                  key={`${s}-${loads[s] ?? ""}`}
                  onBlur={(e) => {
                    const n = parseFloat(e.target.value);
                    setSettings((p) => {
                      const lp = { ...(p.loadsPerTruck ?? {}) };
                      if (isFinite(n) && n > 0) lp[s] = n;
                      else delete lp[s];
                      return { ...p, loadsPerTruck: lp };
                    });
                  }}
                />
              </label>
            ))}
          </div>
        </details>
      </Card>

      <Card id="mk-lanes" title="Lanes that stay moving">
        {suggestions.length === 0 ? (
          <p className="mb-3 text-sm text-muted-foreground">
            Needs carrier stats and loads-per-truck values to suggest lanes.
          </p>
        ) : (
          <ul className="mb-4 space-y-1 text-sm">
            {suggestions.map((s) => (
              <li
                key={`${s.from}${s.to}`}
                className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1"
              >
                <span>
                  {s.from} → {s.to}{" "}
                  <span className="text-muted-foreground">
                    · ~{s.miles} mi · {loads[s.to]} loads/truck
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => addLane(s.from, s.to)}
                >
                  Save
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mb-1 text-sm font-medium">Your lanes</div>
        <div className="mb-3 flex items-end gap-2">
          <div className="w-28">
            <label className="text-xs text-muted-foreground">From</label>
            <StateInput
              label="Lane from"
              value={laneFrom}
              onChange={setLaneFrom}
            />
          </div>
          <div className="w-28">
            <label className="text-xs text-muted-foreground">To</label>
            <StateInput label="Lane to" value={laneTo} onChange={setLaneTo} />
          </div>
          <Button
            size="sm"
            onClick={() =>
              STATE_NAMES[laneFrom] && STATE_NAMES[laneTo]
                ? addLane(laneFrom, laneTo)
                : toast.error("Use valid states")
            }
          >
            Add
          </Button>
        </div>
        {lanes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No lanes saved.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {lanes.map((l) => {
              const v = verdict(l.to);
              return (
                <li
                  key={l.id}
                  className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1"
                >
                  <span>
                    {l.from} → {l.to}{" "}
                    <span className="text-muted-foreground">
                      · {EQ_LABEL[l.equipment as Equip] ?? l.equipment} · ~
                      {Math.round(haversineMiles(l.from, l.to) * 1.2)} mi
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge
                      variant={
                        v === "Go"
                          ? "default"
                          : v === "Skip"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {v}
                    </Badge>
                    <Button
                      size="xs"
                      variant="ghost"
                      className="text-muted-foreground"
                      aria-label="Remove lane"
                      onClick={() =>
                        setLanes((p) => p.filter((x) => x.id !== l.id))
                      }
                    >
                      Remove
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card id="mk-map" title="Map" right={<Clocks />}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Input
            aria-label="Search state"
            className="max-w-48"
            placeholder="Search state"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <ToggleGroup
            variant="outline"
            size="sm"
            aria-label="Color by"
            value={[colorBy]}
            onValueChange={(v) => {
              if (v[0]) setColorBy(v[0] as "tz" | "heat");
            }}
          >
            <ToggleGroupItem value="tz">Time zone</ToggleGroupItem>
            <ToggleGroupItem value="heat">Carrier heat</ToggleGroupItem>
          </ToggleGroup>
          {colorBy === "tz" && (
            <span className="flex gap-2 text-xs">
              {["EST", "CST", "MST", "PST"].map((z) => (
                <span key={z} className="flex items-center gap-1">
                  <i
                    className="inline-block size-3 rounded-sm"
                    style={{ background: TZ_COLOR[z] }}
                  />
                  {z}
                </span>
              ))}
            </span>
          )}
          <span className="text-xs text-muted-foreground">
            ✓ = easy to deliver into
          </span>
        </div>
        <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
          <TileMap
            colorBy={colorBy}
            counts={counts}
            easy={easy}
            selected={sel}
            onSelect={setSel}
            highlight={highlight}
          />
          <aside
            className="rounded-md border border-border p-3 text-sm"
            aria-live="polite"
          >
            {!sel ? (
              <p className="text-muted-foreground">Click a state.</p>
            ) : (
              <div className="space-y-1">
                <div className="font-semibold">
                  {STATE_NAMES[sel]} ({sel})
                </div>
                <div className="text-xs text-muted-foreground">
                  {STATE_TZ[sel]} · {REGION_LABEL[REGION_OF[sel]] ?? ""}
                </div>
                <div>Diesel: ${fmt(dieselFor(sel))}/gal</div>
                <div>
                  Spot ({EQ_LABEL[equip]}):{" "}
                  {spot != null ? `$${fmt(spot)}/mi` : "—"}
                </div>
                <div>Loads per truck: {loads[sel] ?? "—"}</div>
                <div>Carriers: {counts[sel]?.toLocaleString() ?? "—"}</div>
                <div>
                  {easy.has(sel)
                    ? "Easy to deliver into"
                    : tough.has(sel)
                      ? "Tougher"
                      : ""}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  onClick={() => setLaneTo(sel)}
                >
                  Use as lane destination
                </Button>
              </div>
            )}
          </aside>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Fuel calculator">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs">
              MPG
              <Input
                type="number"
                step="0.1"
                value={mpg}
                onChange={(e) => setMpg(parseFloat(e.target.value) || 0)}
              />
            </label>
            <label className="text-xs">
              Tank size (gal)
              <Input
                type="number"
                value={tank}
                onChange={(e) => setTank(parseFloat(e.target.value) || 0)}
              />
            </label>
          </div>
          <div className="mt-3 space-y-1 text-sm">
            <div>
              Diesel used: ${fmt(refPrice)}/gal {sel ? `(${sel})` : "(U.S.)"}
            </div>
            <div>
              Cost per mile:{" "}
              {refPrice != null && mpg > 0
                ? `$${(refPrice / mpg).toFixed(3)}`
                : "—"}
            </div>
            <div>
              Cost per tank:{" "}
              {refPrice != null ? `$${(refPrice * tank).toFixed(0)}` : "—"}
            </div>
            <div>Range: {Math.round(mpg * tank)} mi</div>
          </div>
        </Card>
        <Card title="Trip planner">
          <div className="space-y-2">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="text-xs text-muted-foreground">Start</label>
                <StateInput label="Start" value={start} onChange={setStart} />
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setStart(end);
                  setEnd(start);
                  setStops((s) => s.slice().reverse());
                }}
              >
                Swap
              </Button>
              <div className="flex-1">
                <label className="text-xs text-muted-foreground">
                  Destination
                </label>
                <StateInput label="Destination" value={end} onChange={setEnd} />
              </div>
            </div>
            {stops.map((s, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="flex-1">
                  <StateInput
                    label={`Stop ${i + 1}`}
                    value={s}
                    onChange={(v) =>
                      setStops((p) => p.map((x, j) => (j === i ? v : x)))
                    }
                  />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setStops((p) => p.filter((_, j) => j !== i))}
                >
                  Remove
                </Button>
              </div>
            ))}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setStops((p) => [...p, ""])}
            >
              Add stop
            </Button>
          </div>
          <div className="mt-3 space-y-1 text-sm">
            {route.some((s) => !CENTROIDS[s]) ? (
              <p className="text-muted-foreground">
                Enter valid state codes or names.
              </p>
            ) : (
              <>
                <div>Miles (straight line x1.2): {miles.toLocaleString()}</div>
                <div>
                  Fuel cost:{" "}
                  {fuelCost != null ? `$${fuelCost.toFixed(0)}` : "—"}
                </div>
                <div>
                  Est. rate ({EQ_LABEL[equip]}):{" "}
                  {estRate != null
                    ? `$${estRate.toFixed(0)}`
                    : "set a spot rate"}
                </div>
              </>
            )}
          </div>
        </Card>
      </div>

      <footer className="pb-6 text-xs text-muted-foreground">
        Sources: EIA weekly retail diesel (via /api/market/diesel), FMCSA census
        carrier counts, {FREIGHT_SOURCE}, manually entered spot rates and loads
        per truck. Checked at {checkedAt || "…"}.
      </footer>
    </div>
  );
}
