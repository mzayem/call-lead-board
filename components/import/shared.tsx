"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sel } from "@/components/leads/util";
import { useStore } from "@/lib/store";
import { enrol } from "@/lib/client";
import { toast } from "@/components/app/toast";

export function ImportTabs({ active }: { active: "carriers" | "csv" }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-4">
      <h1 className="text-xl font-semibold">Find Leads</h1>
      <Tabs value={active}>
        <TabsList>
          <TabsTrigger value="carriers" nativeButton={false} render={<Link href="/import" />}>Carriers</TabsTrigger>
          <TabsTrigger value="csv" nativeButton={false} render={<Link href="/import/csv" />}>Upload CSV</TabsTrigger>
          <TabsTrigger value="suppliers" disabled title="Needs a shipper data source">Suppliers (needs a shipper data source)</TabsTrigger>
        </TabsList>
      </Tabs>
    </div>
  );
}

/** Timestamp like "12/15/2026 3:07 PM" in the user's timezone from settings. */
export function importTag(tz: string, d = new Date()) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: tz && tz !== "auto" ? tz : undefined, month: "2-digit", day: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(d);
  } catch {
    parts = new Intl.DateTimeFormat("en-US", { month: "2-digit", day: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(d);
  }
  const g = (t: string) => parts.find(p => p.type === t)?.value ?? "";
  return `${g("month")}/${g("day")}/${g("year")} ${g("hour")}:${g("minute")} ${g("dayPeriod").toUpperCase()}`;
}

export function SequenceModal({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const [sequences] = useStore("sequences");
  const [seqId, setSeqId] = useState(sequences[0]?.id ?? "");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  async function go() {
    const seq = sequences.find(s => s.id === seqId);
    if (!seq || !ids.length) return;
    setBusy(true);
    const t = toast.loading(`Enrolling 0/${ids.length}…`);
    try {
      const start = new Date(`${date}T09:00:00`);
      for (let i = 0; i < ids.length; i += 500) {
        await enrol(ids.slice(i, i + 500), seq, start);
        const done = Math.min(ids.length, i + 500);
        t.update(`Enrolling ${done}/${ids.length}…`, done, ids.length);
      }
      t.success(`Enrolled ${ids.length} in ${seq.name}`);
      onClose();
    } catch (e) { t.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        <DialogHeader><DialogTitle>Add {ids.length} to a sequence?</DialogTitle></DialogHeader>
        <div className="grid gap-1.5"><Label className="text-sm">Sequence</Label>
          <Sel className="w-full" label="Sequence" value={seqId} onChange={setSeqId} options={sequences.map(s => ({ value: s.id, label: s.name }))} />
        </div>
        <div className="grid gap-1.5"><Label className="text-sm">Day 1 date</Label>
          <Input type="date" className="h-8 text-xs" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Skip</Button>
          <Button size="sm" onClick={go} disabled={busy || !seqId}>{busy ? "Enrolling..." : "Start sequence"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
