"use client";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const R = 52, C = 2 * Math.PI * R;

/** Calls made today against the leads still due. */
export function TodayCard({ dials, connects, due, cap, loading, onStart }: { dials: number; connects: number; due: number; cap: number; loading: boolean; onStart: () => Promise<void> }) {
  const total = dials + due;
  const done = total ? dials / total : 0;
  const rate = dials ? Math.round((connects / dials) * 1000) / 10 + "%" : "0%";
  return (
    <section className="flex flex-col rounded-card border border-border bg-card p-5 shadow-soft" aria-label="Today">
      <h2 className="text-base font-semibold">Today</h2>
      {loading ? <Skeleton className="mt-4 h-32 w-full" /> : (
        <div className="flex flex-1 items-center gap-4 py-3">
          <div className="relative size-32 shrink-0" role="img" aria-label={`${dials} calls made, ${due} leads still due`}>
            <svg viewBox="0 0 120 120" className="size-full -rotate-90">
              <defs><linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{ stopColor: "#ffc24d" }} /><stop offset="1" style={{ stopColor: "#e8860c" }} /></linearGradient></defs>
              <circle cx="60" cy="60" r={R} fill="none" strokeWidth="10" className="stroke-secondary" />
              <circle cx="60" cy="60" r={R} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - done)}
                stroke="url(#ring)"
                className="transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none" style={{ opacity: done ? 1 : 0 }} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[28px] leading-none font-semibold tabular-nums">{dials}</span>
              <span className="mt-1 text-xs text-muted-foreground">{due} due</span>
            </div>
          </div>
          {dials ? (
            <dl className="grid flex-1 gap-2 text-sm">
              {([["Dials", dials], ["Connects", connects], ["Connect rate", rate]] as const).map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-2"><dt className="text-muted-foreground">{k}</dt><dd className="text-base font-semibold tabular-nums">{v}</dd></div>
              ))}
            </dl>
          ) : (
            <div className="flex-1 space-y-2">
              <p className="text-sm">No calls yet today</p>
              <Button variant="call" onClick={onStart}><Phone />Start calling</Button>
            </div>
          )}
        </div>
      )}
      {cap > 0 && <p className="text-xs text-muted-foreground tabular-nums">{dials} of your {cap} daily call cap</p>}
    </section>
  );
}
