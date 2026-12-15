"use client";
import { PageHeader } from "@/components/app/page-header";
import { LeadList } from "@/components/leads/lead-list";

export default function Page() {
  return (
    <div className="p-4">
      <PageHeader title="Customers" />
      <LeadList scope="customers" />
    </div>
  );
}
