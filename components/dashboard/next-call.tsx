"use client";
import { useActiveSequenceId } from "@/hooks/use-active-sequence";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowUpRight, Phone, SkipForward } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LiveClock } from "@/components/app/lead-bits";
import { openerFor } from "@/components/app/reach-dock";
import { toast } from "@/components/app/toast";
import { fmtPhone } from "@/components/leads/util";
import { startCall } from "@/lib/call-session";
import { skipStep } from "@/lib/client";
import { EQUIP_LABEL, STATE_NAMES, STATE_TZ } from "@/lib/constants";
import { displayName } from "@/lib/format";
import { useSettings, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { useNextLead } from "@/hooks/use-next-lead";

const shell = "glass flex min-h-64 flex-col rounded-card p-5";

/** The one thing to do next: call this lead. */
export function NextCall({ next, dueElsewhere, onStart }: { next: ReturnType<typeof useNextLead>; dueElsewhere: number; onStart: () => Promise<void> }) {
  const [s] = useSettings();
  const [sequences] = useStore("sequences");
  const router = useRouter();
  const [full, setFull] = useState(false);
  const { lead, loading, error } = next;
  const activeId = useActiveSequenceId();
  const seq = sequences.find((x) => x.id === activeId);
  // tells the page the card is on screen, so a phone can drop the dock that repeats it
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => document.body.toggleAttribute("data-next-call", e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => { io.disconnect(); document.body.removeAttribute("data-next-call"); };
  }, [lead?.id]);

  if (loading) return (
    <section className={shell} aria-busy="true" aria-label="Next call">
      <Skeleton className="h-4 w-24" /><Skeleton className="mt-3 h-9 w-2/3" /><Skeleton className="mt-3 h-4 w-1/2" /><Skeleton className="mt-4 h-10 w-full" /><Skeleton className="mt-auto h-11 w-40" />
    </section>
  );
  if (!lead) return (
    <section className={cn(shell, "justify-center gap-3")} aria-label="Next call">
      <h2 className="text-[1.5rem] font-semibold">
        {error ? "Could not load your next lead" : !activeId ? "Create a sequence to start calling" : `Nobody left to call in ${seq?.name ?? "this sequence"} today`}
      </h2>
      <p className="text-sm text-muted-foreground">
        {error || (!activeId ? "Make one on the Sequences page and your next lead appears here." : dueElsewhere > 0 ? `${dueElsewhere} due in your other sequences.` : "Add leads to a sequence or pick up your follow-ups.")}
      </p>
      <div className="flex flex-wrap gap-2">
        {error ? <Button onClick={next.reload}>Try again</Button> : <>
          <Link href="/sequence" className={buttonVariants()}>Open sequences</Link>
          <Link href="/follow-ups" className={buttonVariants({ variant: "outline" })}>Follow-ups</Link>
          {activeId && <Button variant="ghost" onClick={onStart}>Go through the list again</Button>}
        </>}
      </div>
    </section>
  );

  const tz = lead.timezone || (lead.state ? STATE_TZ[lead.state] : undefined);
  const opener = openerFor(lead, s.userName, s.company);
  const equipment = lead.equipment.map((e) => EQUIP_LABEL[e] ?? e).join(", ");
  const skip = async () => {
    try {
      await skipStep(lead);
      toast.success(`Skipped ${lead.stepLabel ?? "step"} for ${displayName(lead.company)}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    // keyed so the next lead slides in after the last one is logged
    <section ref={card} key={lead.id} className={cn(shell, "animate-in fade-in slide-in-from-bottom-3 duration-300")} aria-label="Next call">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <h2 className="font-semibold text-foreground">Next call</h2>
        {lead.stepLabel && <span>{lead.stepLabel}</span>}
        <span className="tabular-nums">{next.left} left today</span>
      </div>
      <p className="mt-2 text-[1.875rem] leading-tight font-semibold tracking-tight wrap-break-word">{displayName(lead.ownerName || lead.company)}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        {lead.ownerName && <span className="font-medium text-foreground">{displayName(lead.company)}</span>}
        {lead.state && <span>{STATE_NAMES[lead.state] ?? lead.state}</span>}
        <LiveClock tz={tz} />
        {equipment && <span>{equipment}</span>}
      </p>
      {opener && (
        <div className="mt-3">
          <p className={cn("max-w-[75ch] text-sm leading-relaxed", full ? "whitespace-pre-wrap" : "line-clamp-2")}>{opener}</p>
          {opener.length > 150 && <Button size="xs" variant="link" className="px-0" aria-expanded={full} onClick={() => setFull((v) => !v)}>{full ? "Show less" : "Show full script"}</Button>}
        </div>
      )}
      {lead.watchOuts && <p role="note" className="mt-1 flex items-start gap-2 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span className="line-clamp-2">{lead.watchOuts}</span></p>}
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
        <Button size="lg" variant="call" className="min-w-36" disabled={!lead.phone} onClick={() => startCall(lead)}><Phone />{lead.phone ? "Call" : "No number"}</Button>
        {lead.phone && <span className="text-[1.5rem] font-semibold tabular-nums">{fmtPhone(lead.phone)}</span>}
        <span className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={skip}><SkipForward />Skip step</Button>
          <Button variant="outline" onClick={() => router.push(`/prospecting/${lead.id}?queue=1`)}>Open lead<ArrowUpRight /></Button>
        </span>
      </div>
    </section>
  );
}
