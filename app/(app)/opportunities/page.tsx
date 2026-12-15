"use client";
import { useState } from "react";
import { PageHeader } from "@/components/app/page-header";
import { LeadList } from "@/components/leads/lead-list";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function Page() {
  const [tab, setTab] = useState<"open" | "lost">("open");
  return (
    <div className="p-4">
      <PageHeader title="Opportunities & Trials" />
      <Tabs className="mb-3" value={tab} onValueChange={v => setTab(v as "open" | "lost")}>
        <TabsList>
          <TabsTrigger value="open">Open</TabsTrigger>
          <TabsTrigger value="lost">Closed lost</TabsTrigger>
        </TabsList>
      </Tabs>
      <LeadList key={tab} scope={tab === "open" ? "opportunities" : "closed_lost"} />
    </div>
  );
}
