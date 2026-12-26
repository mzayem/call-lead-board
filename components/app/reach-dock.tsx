"use client";
import { useActiveSequenceId } from "@/hooks/use-active-sequence";
import { useIsMobile } from "@/hooks/use-mobile";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, ChevronDown, ChevronUp, Map as MapIcon, Phone, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fmtPhone } from "@/components/leads/util";
import { logCall, scheduleFollowUp, seqFor } from "@/lib/client";
import { currentAction, renderTemplate } from "@/lib/sequence";
import { useSettings } from "@/lib/store";
import { endCall, startCall, useCallSession, type CallSession } from "@/lib/call-session";
import { useApiData } from "@/hooks/use-api-data";
import { useNextLead } from "@/hooks/use-next-lead";
import { displayName } from "@/lib/format";
import { DISPOSITIONS, STATE_NAMES, STATE_TZ } from "@/lib/constants";
import type { Lead } from "@/lib/types";
import { cn } from "@/lib/utils";
import { UsTileMap, TzLegend } from "./us-map";
import { LiveClock } from "./lead-bits";
import { SelectField } from "./select-field";
import { toast } from "./toast";

const COMMON = ["no_answer", "lvm", "connected", "callback", "interested", "not_interested", "has_dispatcher", "bad_number"];
const tzOf = (l: Lead) => l.timezone || (l.state ? STATE_TZ[l.state] : undefined);

/** What to say: the lead's own opener, else the sequence step's talk track. */
export function openerFor(lead: Lead, userName: string, company: string) {
  if (lead.opener) return lead.opener;
  const seq = seqFor(lead.sequenceId);
  const talk = seq?.showTalkTrack ? currentAction(seq, lead)?.talkTrack : "";
  return talk ? renderTemplate(talk, lead, userName, company) : (lead.talkingPoint ?? "");
}

export function ReachDock() {
  const call = useCallSession();
  const mobile = useIsMobile();
  const [openPref, setOpen] = useState<boolean | null>(null);
  const open = openPref ?? (!mobile || !!call);
  const [map, setMap] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const activeId = useActiveSequenceId();
  const next = useNextLead(activeId);
  const box = useRef<HTMLDivElement>(null);
  // pages pad their bottom by this, so the dock never hides the last row or button
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--dock-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const lead = next.lead;
  // a lead page has its own Dial button, so a phone does not need the idle dock there too
  const onLead = /^\/(prospecting|sequence)\/[^/]+$/.test(usePathname());
  return (
    <>
      <div ref={box} data-dock-idle={call ? undefined : ""} className={cn("pointer-events-none absolute inset-x-0 bottom-1 z-40 flex justify-center", onLead && !call && "max-md:hidden")}>
        <section aria-label="Call dock" className={cn("glass pointer-events-auto max-w-full", call && open ? "w-[45rem] rounded-card" : "rounded-[999px]")}>
          {!open ? (
            <div className="flex items-center gap-2 p-1.5">
              <Button size="icon" variant="ghost" onClick={() => setOpen(true)} aria-label="Expand call dock"><ChevronUp /></Button>
              <span className="pr-3 text-sm font-medium tabular-nums">{call ? "Call in progress" : `${next.left} to call`}</span>
            </div>
          ) : call ? (
            <ActiveCall key={`${call.lead.id}|${call.startedAt}`} call={call} onCollapse={() => setOpen(false)} />
          ) : (
            <div className="flex items-center gap-3 p-2">
              <Button size="icon" variant="ghost" onClick={() => setOpen(false)} aria-label="Collapse call dock"><ChevronDown /></Button>
              <div className="min-w-0 max-w-[23.75rem]">
                {!activeId ? (
                  <Link href="/sequence" className="text-sm font-medium text-primary hover:underline">Create a sequence to start calling</Link>
                ) : lead ? (
                  <>
                    <Link href={`/prospecting/${lead.id}?queue=1`} className="block truncate text-sm font-semibold hover:underline">{displayName(lead.ownerName || lead.company)}</Link>
                    <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span className="truncate">{[lead.ownerName && displayName(lead.company), lead.state].filter(Boolean).join(", ")}</span>
                      <LiveClock tz={tzOf(lead)} />
                      <span className="tabular-nums">{next.left} left</span>
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">{next.loading ? "Loading next lead…" : next.error ? "Could not load the next lead" : "Nobody left to call today"}</p>
                )}
              </div>
              {lead && <Button size="lg" variant="call" onClick={() => startCall(lead)}><Phone />Call</Button>}
              <Button size="icon" variant="ghost" onClick={() => setMap(true)} aria-label="US map" title="US time zones"><MapIcon /></Button>
            </div>
          )}
        </section>
      </div>
      <Dialog open={map} onOpenChange={setMap}>
        <DialogContent className="sm:max-w-2xl">
          <DialogTitle>US time zones</DialogTitle>
          <UsTileMap colorBy="tz" onSelect={setSel} selected={sel} />
          <TzLegend />
          {sel && <p className="text-sm">{STATE_NAMES[sel] ?? sel} · {STATE_TZ[sel]} · <LiveClock tz={STATE_TZ[sel]} /></p>}
        </DialogContent>
      </Dialog>
    </>
  );
}

const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function ActiveCall({ call, onCollapse }: { call: CallSession; onCollapse: () => void }) {
  const [s] = useSettings();
  const { data } = useApiData<Lead>(`/api/leads/${call.lead.id}`);
  const lead = data?.id === call.lead.id ? data : call.lead;
  const [note, setNote] = useState("");
  const [all, setAll] = useState(false);
  const [full, setFull] = useState(false);
  const [saving, setSaving] = useState("");
  const [fu, setFu] = useState<null | { date: string; time: string; priority: string }>(null);
  const opener = openerFor(lead, s.userName, s.company);

  // logged somewhere else (the lead page): close, so the same call isn't logged twice
  const loggedElsewhere = !saving && !fu && !!data?.lastCallAt && new Date(data.lastCallAt).getTime() >= call.startedAt;
  useEffect(() => {
    if (loggedElsewhere) endCall();
  }, [loggedElsewhere]);

  async function log(disposition: string) {
    if (saving) return;
    setSaving(disposition);
    try {
      await logCall(lead, { disposition, note });
      toast.success("Call logged");
      if (disposition === "callback") setFu({ date: tomorrow(), time: "09:00", priority: "med" });
      else endCall();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving("");
    }
  }
  async function saveFollowUp() {
    if (!fu) return;
    try {
      await scheduleFollowUp(lead, { ...fu, remind: false });
      toast.success("Follow-up set");
      endCall();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="max-h-[calc(100dvh-140px)] space-y-3 overflow-y-auto p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{displayName(lead.ownerName || lead.company)}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <span>{[lead.ownerName && displayName(lead.company), lead.state].filter(Boolean).join(", ")}</span>
            <LiveClock tz={tzOf(lead)} />
            <span className="tabular-nums text-foreground">{fmtPhone(lead.phone)}</span>
          </p>
        </div>
        <Link href={`/prospecting/${lead.id}?queue=1`} className={buttonVariants({ variant: "outline", size: "sm" })}>Open lead</Link>
        <Button size="icon-sm" variant="ghost" onClick={onCollapse} aria-label="Collapse call dock"><ChevronDown /></Button>
        <Button size="icon-sm" variant="ghost" onClick={endCall} aria-label="Close without logging" title="Close without logging"><X /></Button>
      </div>

      {fu ? (
        <div className="space-y-3 rounded-inner border border-border bg-card p-3">
          <p className="text-sm font-semibold">When should you call back?</p>
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Follow-up date" type="date" className="w-auto" value={fu.date} onChange={(e) => setFu({ ...fu, date: e.target.value })} />
            <Input aria-label="Follow-up time" type="time" className="w-auto" value={fu.time} onChange={(e) => setFu({ ...fu, time: e.target.value })} />
            <SelectField label="Priority" value={fu.priority} onChange={(v) => setFu({ ...fu, priority: v })}
              options={[{ value: "high", label: "High" }, { value: "med", label: "Med" }, { value: "low", label: "Low" }]} />
          </div>
          <div className="flex gap-2">
            <Button onClick={saveFollowUp}>Set follow-up</Button>
            <Button variant="ghost" onClick={endCall}>No follow-up</Button>
          </div>
        </div>
      ) : (
        <>
          {opener && (
            <div className="rounded-inner border border-border bg-card p-3">
              <p className={cn("text-sm leading-relaxed whitespace-pre-wrap", !full && "line-clamp-3")}>{opener}</p>
              {opener.length > 180 && <Button size="xs" variant="link" className="px-0" onClick={() => setFull((v) => !v)}>{full ? "Show less" : "Show full script"}</Button>}
            </div>
          )}
          {lead.watchOuts && (
            <p role="note" className="flex items-start gap-2 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{lead.watchOuts}</p>
          )}
          <Textarea aria-label="Call note" placeholder="Note (saved with the result)" className="min-h-16" value={note} onChange={(e) => setNote(e.target.value)} />
          <div role="group" aria-label="Log the result" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DISPOSITIONS.filter((d) => all || COMMON.includes(d.code)).map((d) => (
              <Button key={d.code} variant="outline" className="h-11" disabled={!!saving} loading={saving === d.code} onClick={() => { void log(d.code); }}>{d.label}</Button>
            ))}
          </div>
          <Button size="xs" variant="link" className="px-0" onClick={() => setAll((v) => !v)}>{all ? "Fewer results" : "More results"}</Button>
        </>
      )}
    </div>
  );
}
