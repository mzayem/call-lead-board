"use client";
import * as React from "react";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RunningTab, useStats } from "@/components/sequence/running";
import { AllSequences } from "@/components/sequence/all-sequences";
import { TemplatesTab } from "@/components/sequence/templates";
import { OffersTab } from "@/components/sequence/offers";
import { AgreementTab } from "@/components/sequence/agreement";

const TABS = [["running", "Running"], ["all", "All Sequences"], ["templates", "Email Templates"], ["offers", "Load Offers"], ["agreement", "Agreement"]] as const;

function Inner() {
  const router = useRouter(); const sp = useSearchParams();
  const tab = sp.get("tab") ?? "running";
  const stats = useStats();
  const counts = Object.fromEntries((stats?.sequences ?? []).map(s => [s.id, s.enrolled]));
  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">Sequences</h1>
        <Popover>
          <PopoverTrigger render={<Badge variant="outline" className="cursor-pointer text-muted-foreground hover:bg-muted" />}>What is a sequence?</PopoverTrigger>
          <PopoverContent className="w-80 text-sm">A sequence is a timed plan of calls, emails and texts. Add a carrier to one and it tells you what to do each day: Day 1 call and email, Day 4 follow up, and so on, ending with a break-up email. Only what is due today shows up in Running.</PopoverContent>
        </Popover>
      </div>
      <Tabs value={tab} onValueChange={k => router.replace(`/sequence?tab=${k}`)}>
        <TabsList className="h-auto flex-wrap">
          {TABS.map(([k, l]) => <TabsTrigger key={k} value={k}>{l}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      {tab === "running" && <RunningTab />}
      {tab === "all" && <AllSequences counts={counts} />}
      {tab === "templates" && <TemplatesTab />}
      {tab === "offers" && <OffersTab />}
      {tab === "agreement" && <AgreementTab />}
    </div>
  );
}
export default function SequencePage() { return <Suspense><Inner /></Suspense>; }
