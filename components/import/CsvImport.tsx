"use client";
import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sel } from "@/components/leads/util";
import { api } from "@/lib/client";
import { useSettings, setStore, notifyChanged } from "@/lib/store";
import { EQUIPMENT } from "@/lib/constants";
import { normPhone } from "@/lib/normalize";
import { toast } from "@/components/app/toast";
import { SequenceModal, importTag } from "./shared";

const FIELDS = [
  ["company", "Company"], ["ownerName", "Owner / contact"], ["phone", "Phone"], ["email", "Email"], ["state", "State"], ["city", "City"], ["zip", "Zip"],
  ["dotNumber", "USDOT"], ["mcNumber", "MC"], ["trucks", "Trucks"], ["equipment", "Equipment"],
] as const;
type Field = (typeof FIELDS)[number][0];
const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
const ALIASES: Record<Field, string[]> = {
  company: ["company", "companyname", "legalname", "legal", "dbaname", "dba", "carrier", "carriername", "name"],
  ownerName: ["owner", "ownername", "contact", "contactname", "officer", "companyofficer1", "companyofficer", "fullname"],
  phone: ["phone", "telephone", "cell", "cellphone", "phonenumber", "mobile"],
  email: ["email", "emailaddress"],
  state: ["state", "phystate", "st"],
  city: ["city", "phycity"],
  zip: ["zip", "zipcode", "postal", "postalcode", "phyzip"],
  dotNumber: ["dot", "usdot", "dotnumber", "usdotnumber"],
  mcNumber: ["mc", "mcnumber", "docket", "docketnumber", "mcmxff", "docket1"],
  trucks: ["trucks", "powerunits", "units", "truckunits", "fleetsize", "numtrucks"],
  equipment: ["equipment", "trailer", "trailertype", "equipmenttype"],
};
function autoMap(headers: string[]): Record<string, Field | ""> {
  const m: Record<string, Field | ""> = {}; const used = new Set<Field>();
  for (const [f] of FIELDS) for (const alias of ALIASES[f]) {
    const h = headers.find(x => norm(x) === alias && !(f in {} && false));
    if (h && !(h in m) && !used.has(f)) { m[h] = f; used.add(f); break; }
  }
  for (const h of headers) if (!(h in m)) m[h] = "";
  return m;
}
const EQ_RULES: [RegExp, string][] = [
  [/reef|refrig|cold/, "reefer"], [/step\s*deck|stepdeck/, "step_deck"], [/flat/, "flatbed"], [/conestoga/, "conestoga"], [/power\s*only/, "power_only"],
  [/hot\s*shot/, "hotshot"], [/box/, "box_truck"], [/cargo\s*van|sprinter/, "cargo_van"], [/car\s*haul|auto/, "car_hauler"], [/lowboy|low\s*boy/, "lowboy"],
  [/tank/, "tanker"], [/bulk|hopper|dump/, "dry_bulk"], [/tow/, "tow"], [/van|dry/, "dry_van"],
];
function parseEquip(s: string): string[] {
  const out = new Set<string>();
  for (const part of s.split(/[,;/|]+/)) {
    const t = part.trim().toLowerCase(); if (!t) continue;
    const direct = t.replace(/\s+/g, "_");
    if ((EQUIPMENT as readonly string[]).includes(direct)) { out.add(direct); continue; }
    const hit = EQ_RULES.find(([re]) => re.test(t)); if (hit) out.add(hit[1]);
  }
  return [...out];
}

type Built = { lead: Record<string, unknown>; errors: string[] };
function build(row: Record<string, string>, map: Record<string, Field | "">): Built {
  const lead: Record<string, unknown> = {}; const errors: string[] = [];
  for (const [h, f] of Object.entries(map)) {
    if (!f) continue;
    const v = (row[h] ?? "").toString().trim(); if (!v) continue;
    if (f === "equipment") lead.equipment = parseEquip(v); else if (!lead[f]) lead[f] = v;
  }
  if (!lead.company) errors.push("Missing company");
  if (lead.phone && !normPhone(lead.phone)) errors.push("Bad phone");
  return { lead, errors };
}

export default function CsvImport() {
  const [settings] = useSettings();
  const [headers, setHeaders] = useState<string[]>([]);
  const [data, setData] = useState<Record<string, string>[]>([]);
  const [map, setMap] = useState<Record<string, Field | "">>({});
  const [fileName, setFileName] = useState(""); const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [report, setReport] = useState<{ created: number; skipped: number; invalid: number; ids: string[]; tag: string } | null>(null);
  const [seqIds, setSeqIds] = useState<string[] | null>(null);
  const stop = useRef(false);

  function load(file: File) {
    setReport(null);
    Papa.parse<Record<string, string>>(file, {
      header: true, skipEmptyLines: true,
      complete: res => {
        const hs = (res.meta.fields ?? []).filter(Boolean);
        if (!hs.length || !res.data.length) return toast.error("No rows found in that file");
        setHeaders(hs); setData(res.data); setMap(autoMap(hs)); setFileName(file.name);
      },
      error: e => toast.error(e.message),
    });
  }
  const built = useMemo(() => data.map(r => build(r, map)), [data, map]);
  const invalidCount = built.filter(b => b.errors.length).length;
  const mappedCompany = Object.values(map).includes("company");

  async function confirm() {
    const valid = built.filter(b => !b.errors.length).map(b => b.lead);
    if (!valid.length) return toast.error("No valid rows to import");
    const tag = importTag(settings.timezone);
    stop.current = false; setProgress(0);
    const t = toast.loading(`Importing ${valid.length} rows…`);
    const tot = { created: 0, skipped: 0, invalid: invalidCount, ids: [] as string[] };
    try {
      for (let i = 0; i < valid.length; i += 500) {
        if (stop.current) break;
        const j = await api<{ created: number; skipped: number; invalid: number; ids: string[] }>("/api/leads/import", { method: "POST", json: { leads: valid.slice(i, i + 500), tag, source: "csv" } });
        tot.created += j.created; tot.skipped += j.skipped; tot.invalid += j.invalid; tot.ids.push(...(j.ids ?? []));
        const done = Math.min(valid.length, i + 500);
        setProgress(Math.round((done / valid.length) * 100));
        t.update(`Imported ${done}/${valid.length} rows…`, done, valid.length);
      }
      if (tot.created) setStore("recentImports", p => [...p, { tag, at: new Date().toISOString(), count: tot.created }]);
      notifyChanged();
      setReport({ ...tot, tag });
      t.success(`Created ${tot.created}, skipped ${tot.skipped} duplicates, ${tot.invalid} invalid`);
      if (settings.askSequenceAfterImport && tot.ids.length) setSeqIds(tot.ids);
    } catch (e) { t.error((e as Error).message); } finally { setProgress(null); }
  }

  return (
    <div className="space-y-4">
      {!headers.length && (
        <label onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) load(f); }}
          className={`flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-12 cursor-pointer ${drag ? "border-primary bg-primary/10" : "border-border"}`}>
          <span className="font-medium">Drop a CSV here or click to choose</span>
          <span className="text-xs text-muted-foreground">Delimiter is detected automatically. FMCSA/Motus exports work.</span>
          <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) load(f); }} />
        </label>
      )}
      {headers.length > 0 && (
        <>
          <section className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <h2 className="font-semibold">Map columns <span className="text-muted-foreground font-normal text-sm">{fileName} · {data.length} rows</span></h2>
              <Button variant="outline" size="sm" onClick={() => { setHeaders([]); setData([]); setReport(null); }}>Choose another file</Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {headers.map(h => (
                <div key={h} className="flex flex-col gap-1"><Label className="text-xs text-muted-foreground">{h}</Label>
                  <Sel className="w-full" label={h} value={map[h] ?? ""} onChange={v => setMap(p => ({ ...p, [h]: v as Field | "" }))} options={[{ value: "", label: "Ignore" }, ...FIELDS.map(([k, l]) => ({ value: k, label: l }))]} />
                </div>
              ))}
            </div>
            {!mappedCompany && <p className="text-sm text-destructive">Map a column to Company to continue.</p>}
          </section>
          <section className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <h2 className="font-semibold">Preview (first 20) <span className="text-muted-foreground font-normal text-sm">{invalidCount} of {data.length} rows invalid</span></h2>
              <div className="flex gap-2 items-center">
                {progress !== null && <><span className="text-sm">{progress}%</span><Button variant="outline" size="sm" onClick={() => { stop.current = true; }}>Stop</Button></>}
                <Button onClick={confirm} disabled={progress !== null || !mappedCompany || !!report}>Confirm import</Button>
              </div>
            </div>
            {progress !== null && <Progress value={progress} />}
            <div className="overflow-auto rounded-md border border-border">
              <Table className="text-sm">
                <TableHeader className="bg-card text-xs"><TableRow><TableHead className="h-auto p-2">#</TableHead>{FIELDS.map(([k, l]) => <TableHead key={k} className="h-auto p-2">{l}</TableHead>)}<TableHead className="h-auto p-2">Issues</TableHead></TableRow></TableHeader>
                <TableBody>
                  {built.slice(0, 20).map((b, i) => (
                    <TableRow key={i} className={`border-t border-border ${b.errors.length ? "bg-destructive/10" : ""}`}>
                      <TableCell className="p-2 text-muted-foreground">{i + 1}</TableCell>
                      {FIELDS.map(([k]) => <TableCell key={k} className="p-2 whitespace-nowrap">{Array.isArray(b.lead[k]) ? (b.lead[k] as string[]).join(", ") : String(b.lead[k] ?? "")}</TableCell>)}
                      <TableCell className="p-2 text-destructive">{b.errors.join(", ")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </section>
        </>
      )}
      {report && (
        <section className="rounded-lg border border-border bg-card p-4 space-y-2">
          <h2 className="font-semibold">Import complete</h2>
          <p className="text-sm">Created {report.created} · Skipped duplicates {report.skipped} · Invalid {report.invalid} · Tag <code>{report.tag}</code></p>
          {report.ids.length > 0 && <Button variant="outline" onClick={() => setSeqIds(report.ids)}>Add these to a sequence</Button>}
        </section>
      )}
      {seqIds && <SequenceModal ids={seqIds} onClose={() => setSeqIds(null)} />}
    </div>
  );
}
