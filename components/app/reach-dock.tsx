"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Phone, Map as MapIcon, ChevronRight, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api, toQuery } from "@/lib/client";
import type { Lead } from "@/lib/types";
import { useSettings } from "@/lib/store";
import { useApiData } from "@/hooks/use-api-data";
import { UsTileMap, TzLegend } from "./us-map";
import { LiveClock } from "./lead-bits";
import { toast } from "./toast";
import { STATE_NAMES, STATE_TZ } from "@/lib/constants";

export function ReachDock() {
  const [s] = useSettings();
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [map, setMap] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const end = new Date(); end.setHours(23, 59, 59, 999);
  const url = s.activeSequenceId ? `/api/leads?${toQuery({ sequenceId: s.activeSequenceId, dueBefore: end.toISOString(), per: 1 })}` : null;
  const { data } = useApiData<{ total: number }>(url);
  const n = data?.total ?? 0;
  async function callNext() {
    if (!s.activeSequenceId) { toast.info("Pick an active sequence on the dashboard first"); router.push("/dashboard"); return; }
    try {
      const r = await api<{ rows: Lead[] }>(`/api/leads?${toQuery({ sequenceId: s.activeSequenceId, dueBefore: end.toISOString(), sort: "nextDueAt", dir: "asc", per: 1 })}`);
      const l = r.rows[0];
      if (!l) { toast.info("Nobody is due today"); return; }
      router.push(`/prospecting/${l.id}?queue=1`);
    } catch (e) { toast.error((e as Error).message); }
  }
  const first = (s.userName || "").split(" ")[0];
  return (
    <>
      <div className="fixed right-4 bottom-4 z-40 flex items-center gap-1 rounded-full border border-border bg-card p-1 shadow-lg">
        <Button size="icon-sm" variant="ghost" onClick={() => setOpen(o => !o)} aria-label={open ? "Collapse dock" : "Expand dock"}>{open ? <ChevronRight /> : <ChevronLeft />}</Button>
        {open && <>
          <Button size="sm" onClick={callNext} className="rounded-full"><Phone />Call {first || "next"}{n > 0 && <Badge variant="ghost" className="ml-1 bg-primary-foreground/20 px-1.5">{n}</Badge>}</Button>
          <Button size="icon-sm" variant="ghost" onClick={() => setMap(true)} aria-label="US map"><MapIcon /></Button>
        </>}
        {!open && n > 0 && <Badge className="mr-2 px-1.5">{n}</Badge>}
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
