"use client";
import { useState } from "react";
import CarriersTab from "@/components/import/CarriersTab";
import { ImportTabs } from "@/components/import/shared";

export default function ImportPage() {
  const [tab] = useState<"carriers">("carriers");
  void tab;
  return (
    <div className="p-4">
      <ImportTabs active="carriers" />
      <CarriersTab />
    </div>
  );
}
