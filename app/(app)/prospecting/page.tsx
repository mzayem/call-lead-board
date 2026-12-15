"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/app/page-header";
import { LeadList } from "@/components/leads/lead-list";

function Inner() {
  const sp = useSearchParams();
  const init: Record<string, string> = {};
  const tag = sp.get("tag"), q = sp.get("q");
  if (tag) init.tag = tag;
  if (q) init.q = q;
  return (
    <div className="p-4">
      <PageHeader title="All Accounts" tabs={[{ label: "All Accounts", href: "/prospecting", active: true }, { label: "Find Leads", href: "/import" }, { label: "Upload CSV", href: "/import/csv" }]} />
      <LeadList key={`${tag}|${q}`} scope="accounts" initialFilters={init} />
    </div>
  );
}
export default function Page() { return <Suspense><Inner /></Suspense>; }
