"use client";
import { useState } from "react";
import Link from "next/link";
import { CircleCheck, Mail, Phone, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtDateTime } from "@/components/leads/util";
import { DISP_LABEL } from "@/lib/constants";
import { displayName } from "@/lib/format";
import type { Activity } from "@/lib/types";

const PER = 10;
const OTHER: Partial<Record<Activity["type"], string>> = { text: "Text", skip: "Skipped step", note: "Note", stage: "Stage change", import: "Imported", enrich: "Enriched", followup: "Follow-up set", agreement: "Agreement", offer: "Load offer" };
export const isOpp = (a: Activity) => a.type === "stage" && /->\s*opportunity\s*$/i.test((a.note || a.subject || "").trim());

function Marks({ a }: { a: Activity }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {a.type === "call" && <span className="flex items-center gap-1"><Phone className="size-3.5 text-muted-foreground" />Dial</span>}
      {a.type === "call" && a.connected && <span className="flex items-center gap-1 text-success"><CircleCheck className="size-3.5" />Connected</span>}
      {a.type === "email" && <span className="flex items-center gap-1"><Mail className="size-3.5 text-muted-foreground" />Email</span>}
      {isOpp(a)
        ? <span className="flex items-center gap-1 text-primary"><Star className="size-3.5" />Opportunity</span>
        : OTHER[a.type] && <span className="text-muted-foreground">{OTHER[a.type]}</span>}
    </span>
  );
}

/** Today's log. When the date range above is something else, it can be switched to that range. */
export function RecentActivity({ today, inRange, rangeLabel, loading, rangeKey }: { today: Activity[] | null; inRange: Activity[]; rangeLabel: string | null; loading: boolean; rangeKey: string }) {
  const [showRange, setShowRange] = useState(false);
  const ranged = showRange && !!rangeLabel;
  const rows = ranged ? inRange : (today ?? []);
  const busy = ranged ? loading : !today;
  const resetKey = ranged ? rangeKey : "today";
  const [page, setPage] = useState({ key: resetKey, n: 0 });
  const pages = Math.max(1, Math.ceil(rows.length / PER));
  const n = page.key === resetKey ? Math.min(page.n, pages - 1) : 0;
  const go = (d: number) => setPage({ key: resetKey, n: n + d });
  return (
    <section className="rounded-card border border-border bg-card p-5 shadow-soft" aria-label="Recent activity">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Recent activity</h2>
        {rangeLabel && <div role="group" aria-label="Which days" className="flex gap-1">
          <Chip size="sm" active={!ranged} onClick={() => setShowRange(false)}>Today</Chip>
          <Chip size="sm" active={ranged} onClick={() => setShowRange(true)}>{rangeLabel}</Chip>
        </div>}
      </div>
      {busy ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
      ) : !rows.length ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{ranged ? "Nothing logged in this range." : "Nothing logged yet today."}</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.slice(n * PER, (n + 1) * PER).map((a) => (
            <li key={a.id} className="grid min-h-14 items-center gap-x-4 gap-y-1 py-2 text-sm @[53.75rem]:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.6fr)_9rem]">
              <span className="text-muted-foreground tabular-nums">{fmtDateTime(a.at)}</span>
              <span className="truncate">{displayName(a.lead?.ownerName) || "-"}</span>
              <Link href={`/prospecting/${a.leadId}`} className="truncate font-medium text-primary hover:underline">{displayName(a.lead?.company) || "Account"}</Link>
              <Marks a={a} />
              <span>{a.disposition ? DISP_LABEL[a.disposition] || a.disposition : ""}</span>
            </li>
          ))}
        </ul>
      )}
      {rows.length > PER && (
        <div className="mt-3 flex items-center justify-end gap-2 text-xs">
          <span className="text-muted-foreground tabular-nums">{rows.length} rows, page {n + 1} of {pages}</span>
          <Button size="sm" variant="outline" disabled={n === 0} onClick={() => go(-1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={n + 1 >= pages} onClick={() => go(1)}>Next</Button>
        </div>
      )}
    </section>
  );
}
