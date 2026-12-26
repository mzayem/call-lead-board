"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, placeCall, logActivity, patchLead, toQuery } from "@/lib/client";
import { onChanged, useStore } from "@/lib/store";
import { DISP_LABEL } from "@/lib/constants";
import type { Lead } from "@/lib/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/lead-bits";
import { toast } from "@/components/app/toast";

const fmt = (s: string) => new Date(s).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });

async function fetchFollowUps() {
  const out: Lead[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await api<{ rows: Lead[]; total: number }>(`/api/leads?${toQuery({ followUp: "has", sort: "followUpAt", dir: "asc", per: 100, page })}`);
    out.push(...r.rows); if (!r.rows.length || out.length >= r.total) break;
  }
  return out;
}

export default function FollowUpsPage() {
  const [done, setDone] = useStore("followUpsDone");
  const [rows, setRows] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"open" | "done">("open");

  const load = useCallback(() => fetchFollowUps()
    .then(setRows)
    .catch((e: Error) => { toast.error(e.message); })
    .finally(() => setLoading(false)), []);
  useEffect(() => { load(); return onChanged(load); }, [load]);

  const finish = async (l: Lead) => {
    try {
      await patchLead(l.id, { set: { followUpAt: null } });
      setDone(d => [...d, { leadId: l.id, company: l.company, at: l.followUpAt || "", doneAt: new Date().toISOString(), note: l.note || undefined }]);
      await logActivity({ leadId: l.id, type: "followup", note: "Follow-up completed" });
      toast.success("Marked done");
    } catch (e) { toast.error((e as Error).message); }
  };
  const snooze = async (l: Lead, kind: "15" | "60" | "tom") => {
    const d = new Date();
    if (kind === "tom") { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); } else d.setMinutes(d.getMinutes() + Number(kind));
    try { await patchLead(l.id, { set: { followUpAt: d.toISOString() } }); toast.success(`Snoozed to ${fmt(d.toISOString())}`); } catch (e) { toast.error((e as Error).message); }
  };

  const completed = [...done].reverse();
  return (
    <div className="space-y-4 p-4">
      <PageHeader title="Follow Ups" />
      <Tabs value={tab} onValueChange={v => setTab(v as "open" | "done")}>
        <TabsList>
          <TabsTrigger value="open">Open ({rows.length})</TabsTrigger>
          <TabsTrigger value="done">Completed ({done.length})</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "open" ? (!rows.length ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm">
          <p className="mb-3 text-muted-foreground">{loading ? "Loading…" : "No open follow-ups."}</p>
          {!loading && <div className="flex justify-center gap-2"><Link href="/import" className={buttonVariants({ variant: "outline", size: "sm" })}>Open Import</Link><Link href="/prospecting" className={buttonVariants({ variant: "outline", size: "sm" })}>Open All Accounts</Link></div>}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <Table className="text-sm">
            <TableHeader><TableRow className="text-xs">{["When", "Priority", "Lead", "Phone", "Last disposition", "Note", ""].map((h, i) => <TableHead key={i} className="h-auto px-2 py-1.5 font-medium">{h}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{rows.map(l => { const od = !!l.followUpAt && new Date(l.followUpAt) < new Date(); return (
              <TableRow key={l.id} className={`${od ? "text-destructive" : ""}`}>
                <TableCell className="whitespace-nowrap px-2 py-1.5">{l.followUpAt ? fmt(l.followUpAt) : ""}{od && <Badge variant="destructive" className="ml-1 h-4 text-[10px]">overdue</Badge>}</TableCell>
                <TableCell className="px-2 py-1.5 capitalize">{l.followUpPriority || "-"}</TableCell>
                <TableCell className="px-2 py-1.5"><Link href={`/prospecting/${l.id}`} className="font-medium hover:underline">{l.company}</Link><div className="text-xs text-muted-foreground">{l.ownerName}</div></TableCell>
                <TableCell className="px-2 py-1.5">{l.phone ? <button type="button" onClick={() => placeCall(l.phone!)} className="text-primary hover:underline" title="Copy number">Call {l.phone}</button> : "-"}</TableCell>
                <TableCell className="px-2 py-1.5">{l.lastDisposition ? DISP_LABEL[l.lastDisposition] || l.lastDisposition : "-"}</TableCell>
                <TableCell className="max-w-xs truncate px-2 py-1.5 text-muted-foreground" title={l.note || ""}>{l.note}</TableCell>
                <TableCell className="whitespace-nowrap px-2 py-1.5 text-right"><div className="flex justify-end gap-1">
                  <Button size="xs" variant="outline" onClick={() => finish(l)}>Done</Button>
                  <Button size="xs" variant="outline" onClick={() => snooze(l, "15")}>15 min</Button>
                  <Button size="xs" variant="outline" onClick={() => snooze(l, "60")}>1 h</Button>
                  <Button size="xs" variant="outline" onClick={() => snooze(l, "tom")}>Tomorrow 9am</Button>
                  <Link href={`/prospecting/${l.id}`} className={buttonVariants({ variant: "outline", size: "xs" })}>Open</Link></div></TableCell>
              </TableRow>); })}</TableBody>
          </Table>
        </div>
      )) : (
        <div className="rounded-lg border border-border bg-card">
          {!completed.length ? <p className="p-8 text-center text-sm text-muted-foreground">Nothing completed yet.</p> : (
            <ul className="divide-y divide-border text-sm">{completed.map((c, i) => <li key={i} className="flex justify-between gap-2 px-3 py-2">
              <Link href={`/prospecting/${c.leadId}`} className="hover:underline">{c.company}</Link>
              <span className="text-muted-foreground">due {c.at ? fmt(c.at) : "-"} · done {fmt(c.doneAt)}</span></li>)}</ul>)}
        </div>
      )}
    </div>
  );
}
