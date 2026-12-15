"use client";
import CsvImport from "@/components/import/CsvImport";
import { ImportTabs } from "@/components/import/shared";

export default function CsvPage() {
  return (
    <div className="p-4">
      <ImportTabs active="csv" />
      <CsvImport />
    </div>
  );
}
