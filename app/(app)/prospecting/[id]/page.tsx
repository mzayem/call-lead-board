"use client";
import { use } from "react";
import LeadRecord from "@/components/record/lead-record";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <LeadRecord id={id} />;
}
