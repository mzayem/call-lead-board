"use client";
import Link from "next/link";
import { ArrowUpRight, Phone } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PriorityBadge } from "./lead-intel";
import { fmtPhone, LocalTime } from "./util";
import { startCall } from "@/lib/call-session";
import { displayName } from "@/lib/format";
import type { Lead } from "@/lib/types";

/** The lead table on a phone: one card a lead. */
export function LeadCards({ rows, isSelected, onToggle, allSelected, onToggleAll }: { rows: Lead[]; isSelected: (id: string) => boolean; onToggle: (l: Lead) => void; allSelected: boolean; onToggleAll: () => void }) {
  if (!rows.length) return null;
  return (
    <div className="space-y-2">
      <label className="flex min-h-11 items-center gap-2 px-1 text-sm text-muted-foreground">
        <Checkbox checked={allSelected} onCheckedChange={onToggleAll} /> Select all on this page
      </label>
      <ul className="space-y-2">
        {rows.map((l) => (
          <li key={l.id} className={`rounded-inner border bg-card p-3 ${isSelected(l.id) ? "border-primary" : "border-border"}`}>
            <div className="flex items-start gap-3">
              <Checkbox className="mt-1" aria-label={`Select ${l.company}`} checked={isSelected(l.id)} onCheckedChange={() => onToggle(l)} />
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold wrap-break-word">{displayName(l.ownerName || l.company)}</p>
                {l.ownerName && <p className="text-sm text-muted-foreground wrap-break-word">{displayName(l.company)}</p>}
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {l.state && <span>{l.state}</span>}
                  <LocalTime lead={l} />
                  {l.priority && <PriorityBadge p={l.priority} />}
                </p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Button variant="call" className="flex-1" disabled={!l.phone} onClick={() => startCall(l)}><Phone />{l.phone ? `Call ${fmtPhone(l.phone)}` : "No number"}</Button>
              <Link href={`/prospecting/${l.id}`} className={buttonVariants({ variant: "outline", className: "max-md:min-h-11" })}>Open<ArrowUpRight /></Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
