"use client";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { AGE_BUCKETS, EQUIPMENT, EQUIP_LABEL, STATE_NAMES, STAGES, STAGE_LABEL, SCOPES, DISPOSITIONS, TZ_LIST } from "@/lib/constants";
import { ChevronDown, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Sel } from "./util";

export type F = Record<string, string>;
export const csv = (s?: string) => (s ? s.split(",").filter(Boolean) : []);

export const SORTS: [string, string][] = [["", "Default"], ["score", "Score"], ["priority", "Priority"], ["stage", "Stage"], ["state", "State"], ["followUpAt", "Follow-up date"], ["authorityDate", "Authority age"], ["trucks", "Trucks"], ["company", "Company"], ["lastCallAt", "Last call"], ["lastActivityAt", "Last activity"], ["callCount", "Call count"], ["updatedAt", "Recently updated"], ["nextDueAt", "Next due"]];
export const QUICK_ALL: [string, string][] = [["q", "Find"], ["priority", "Priority"], ["ages", "Authority age"], ["states", "State"], ["equipment", "Equipment"], ["tag", "Tag"], ["saved", "Saved filters"], ["owner", "Owner"], ["stages", "Stage"], ["tz", "Time zone"]];
export const DEFAULT_QUICK = ["q", "priority", "ages", "states", "equipment", "tag", "saved"];

export function MultiPick({ label, options, value, onChange, searchable }: { label: string; options: { v: string; l: string; n?: number }[]; value: string[]; onChange: (v: string[]) => void; searchable?: boolean }) {
  const [s, setS] = useState("");
  const shown = options.filter(o => o.l.toLowerCase().includes(s.toLowerCase()));
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="sm" />}>
        {label}{value.length > 0 && <Badge className="h-4 px-1.5">{value.length}</Badge>}<ChevronDown className="size-3" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-80 w-60 gap-2 overflow-auto p-3">
        {searchable && <Input className="h-7 text-xs" placeholder="Search…" aria-label={`Search ${label}`} value={s} onChange={e => setS(e.target.value)} />}
        {value.length > 0 && <Button variant="link" size="xs" className="h-auto justify-start px-0" onClick={() => onChange([])}>Clear</Button>}
        {shown.map(o => (
          <label key={o.v} className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={value.includes(o.v)} onCheckedChange={c => onChange(c ? [...value, o.v] : value.filter(x => x !== o.v))} />
            <span className="flex-1">{o.l}</span>{o.n != null && <span className="text-xs text-muted-foreground">{o.n}</span>}
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export const PRIO_OPTS = [{ v: "P1", l: "P1 Hot" }, { v: "P2", l: "P2 Warm" }, { v: "P3", l: "P3 Cold" }];
export const stateOpts = Object.entries(STATE_NAMES).map(([v, l]) => ({ v, l: `${v} · ${l}` }));
export const equipOpts = EQUIPMENT.map(v => ({ v, l: EQUIP_LABEL[v] }));
export const ageOpts = AGE_BUCKETS.map(b => ({ v: b.key, l: b.label }));

export function TagPick({ f, set, tags }: { f: F; set: (p: F) => void; tags: { tag: string; count: number }[] }) {
  return (
    <Sel label="Tag" value={f.tag ?? ""} onChange={v => set({ tag: v })} options={[{ value: "", label: "Tag: Any" }, { value: "__none__", label: "Untagged" }, ...tags.map(t => ({ value: t.tag, label: `${t.tag} (${t.count})` }))]} />
  );
}

export function QuickBar({ f, set, tags, quick, saved, onSave, onApplySaved, onDeleteSaved, owners }: {
  f: F; set: (p: F) => void; tags: { tag: string; count: number }[]; quick: string[];
  saved: { name: string }[]; onSave: () => void; onApplySaved: (name: string) => void; onDeleteSaved: (name: string) => void; owners: string[];
}) {
  const [q, setQ] = useState(f.q ?? "");
  const [tq, setTq] = useState<ReturnType<typeof setTimeout> | null>(null);
  const [lastQ, setLastQ] = useState(f.q ?? "");
  if ((f.q ?? "") !== lastQ) { setLastQ(f.q ?? ""); setQ(f.q ?? ""); }
  const typeQ = (v: string) => { setQ(v); if (tq) clearTimeout(tq); setTq(setTimeout(() => set({ q: v }), 350)); };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {quick.includes("q") && <Input className="h-7 w-56 text-xs" aria-label="Find by MC, DOT, name or phone" placeholder="Find MC, DOT, name, phone" value={q} onChange={e => typeQ(e.target.value)} />}
      <Chip size="sm" active={f.interested === "1"} title="Replied, tagged Interested, or asked for a call back" onClick={() => set({ interested: f.interested === "1" ? "" : "1" })}>Interested</Chip>
      {quick.includes("priority") && <MultiPick label="Priority" options={PRIO_OPTS} value={csv(f.priority)} onChange={v => set({ priority: v.join(",") })} />}
      {quick.includes("ages") && <MultiPick label="Authority age" options={ageOpts} value={csv(f.ages)} onChange={v => set({ ages: v.join(",") })} />}
      {quick.includes("states") && <MultiPick label="State" searchable options={stateOpts} value={csv(f.states)} onChange={v => set({ states: v.join(",") })} />}
      {quick.includes("equipment") && <MultiPick label="Equipment" options={equipOpts} value={csv(f.equipment)} onChange={v => set({ equipment: v.join(",") })} />}
      {quick.includes("tag") && <TagPick f={f} set={set} tags={tags} />}
      {quick.includes("stages") && <MultiPick label="Stage" options={STAGES.map(v => ({ v, l: STAGE_LABEL[v] }))} value={csv(f.stages)} onChange={v => set({ stages: v.join(",") })} />}
      {quick.includes("tz") && <MultiPick label="Time zone" options={[...TZ_LIST.map(v => ({ v, l: v })), { v: "__none__", l: "No time zone" }]} value={csv(f.tz)} onChange={v => set({ tz: v.join(",") })} />}
      {quick.includes("owner") && <OwnerSel f={f} set={set} owners={owners} />}
      {quick.includes("saved") && (
        <Popover>
          <PopoverTrigger render={<Button variant="outline" size="sm" />}>Saved filters<ChevronDown className="size-3" /></PopoverTrigger>
          <PopoverContent align="start" className="w-60 gap-2 p-3">
            {saved.length === 0 && <p className="text-xs text-muted-foreground">No saved filters for this list.</p>}
            {saved.map(s => (
              <div key={s.name} className="flex items-center justify-between gap-2">
                <Button variant="ghost" size="sm" className="min-w-0 flex-1 justify-start truncate" onClick={() => onApplySaved(s.name)}>{s.name}</Button>
                <Button variant="ghost" size="icon-xs" aria-label={`Delete ${s.name}`} onClick={() => onDeleteSaved(s.name)}><X /></Button>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={onSave}>Save current as…</Button>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

export function OwnerSel({ f, set, owners }: { f: F; set: (p: F) => void; owners: string[] }) {
  return (
    <Sel label="Owner" value={f.owner ?? ""} onChange={v => set({ owner: v })} options={[{ value: "", label: "Owner: Anyone" }, { value: "__none__", label: "Unassigned" }, ...owners.map(o => ({ value: o, label: o }))]} />
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-1"><span className="text-xs font-medium text-muted-foreground">{label}</span>{children}</div>
);

export function SidePanel({ f, set, tags, owners, scope, onClose, onReset, className = "" }: { className?: string; f: F; set: (p: F) => void; tags: { tag: string; count: number }[]; owners: string[]; scope: string; onClose: () => void; onReset: () => void }) {
  const [d, setD] = useState<F>(f);
  const up = (p: F) => setD(x => ({ ...x, ...p }));
  const stageOpts = (scope === "accounts" ? STAGES : SCOPES[scope] ?? []).map(v => ({ v, l: STAGE_LABEL[v] }));
  return (
    <aside className={`flex w-72 shrink-0 flex-col gap-3 overflow-auto rounded-inner border border-border bg-card p-3 ${className}`} aria-label="Filters">
      <div className="flex items-center justify-between"><h2 className="font-medium">Filters <span className="text-xs text-muted-foreground">(match all)</span></h2><Button variant="ghost" size="icon-xs" aria-label="Close filters" onClick={onClose}><X /></Button></div>
      <Row label="Priority"><MultiPick label="Priority" options={PRIO_OPTS} value={csv(d.priority)} onChange={v => up({ priority: v.join(",") })} /></Row>
      <Row label="Segment"><MultiPick label="Segment" options={[{ v: "1", l: "1 New authority" }, { v: "2", l: "2 New in field" }, { v: "3", l: "3 Established underused" }, { v: "4", l: "4 Larger fleets" }]} value={csv(d.segment)} onChange={v => up({ segment: v.join(",") })} /></Row>
      <Row label="State"><MultiPick label="State" searchable options={stateOpts} value={csv(d.states)} onChange={v => up({ states: v.join(",") })} /></Row>
      <Row label="Equipment"><MultiPick label="Include" options={equipOpts} value={csv(d.equipment)} onChange={v => up({ equipment: v.join(",") })} /></Row>
      <Row label="Take out equipment"><MultiPick label="Exclude" options={equipOpts} value={csv(d.excludeEquipment)} onChange={v => up({ excludeEquipment: v.join(",") })} /></Row>
      <Row label="Authority age"><MultiPick label="Age" options={ageOpts} value={csv(d.ages)} onChange={v => up({ ages: v.join(",") })} /></Row>
      <Row label="Authority status"><MultiPick label="Status" options={["active", "inactive", "pending", "suspended"].map(v => ({ v, l: v[0].toUpperCase() + v.slice(1) }))} value={csv(d.status)} onChange={v => up({ status: v.join(",") })} /></Row>
      <Row label="Stage"><MultiPick label="Stage" options={stageOpts} value={csv(d.stages)} onChange={v => up({ stages: v.join(",") })} /></Row>
      <Row label="Time zone"><MultiPick label="Zone" options={[...TZ_LIST.map(v => ({ v, l: v })), { v: "__none__", l: "No time zone" }]} value={csv(d.tz)} onChange={v => up({ tz: v.join(",") })} /></Row>
      <Row label="Tag"><TagPick f={d} set={up} tags={tags} /></Row>
      <Row label="Follow-up">
        <Sel label="Follow-up" value={d.followUp ?? ""} onChange={v => up({ followUp: v })} options={[{ value: "", label: "Any" }, { value: "has", label: "Has one" }, { value: "overdue", label: "Overdue" }, { value: "none", label: "None" }]} />
      </Row>
      <Row label="Last disposition">
        <Sel label="Last disposition" value={d.disposition ? d.disposition : d.excludeDisposition ? "x:" + d.excludeDisposition : ""} onChange={v => up(v.startsWith("x:") ? { disposition: "", excludeDisposition: v.slice(2) } : { disposition: v, excludeDisposition: "" })}
          options={[{ value: "", label: "Any" }, ...DISPOSITIONS.map(x => ({ value: x.code, label: x.label })), ...DISPOSITIONS.map(x => ({ value: "x:" + x.code, label: "Exclude " + x.label }))]} />
      </Row>
      <Row label="No activity">
        <Sel label="No activity" value={d.noActivity ?? ""} onChange={v => up({ noActivity: v })} options={[{ value: "", label: "Any" }, { value: "call", label: "No call" }, { value: "email", label: "No email" }, { value: "neither", label: "Neither" }]} />
      </Row>
      <Row label="Owner / rep"><OwnerSel f={d} set={up} owners={owners} /></Row>
      <Row label="Sort">
        <div className="flex gap-2">
          <Sel label="Sort by" className="flex-1" value={d.sort ?? ""} onChange={v => up({ sort: v })} options={SORTS.map(([v, l]) => ({ value: v, label: l }))} />
          <Sel label="Direction" value={d.dir ?? "desc"} onChange={v => up({ dir: v })} options={[{ value: "asc", label: "Asc" }, { value: "desc", label: "Desc" }]} />
        </div>
      </Row>
      <div className="flex gap-2"><Button size="sm" onClick={() => set(d)}>Apply</Button><Button size="sm" variant="outline" onClick={() => { onReset(); setD({}); }}>Reset</Button></div>
    </aside>
  );
}
