"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type PageTab = { label: string; href: string; active?: boolean };
export function PageHeader({ title, actions, tabs, subtitle }: { title: ReactNode; actions?: ReactNode; tabs?: PageTab[]; subtitle?: ReactNode }) {
  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-xl font-semibold tracking-tight">{title}</h1>{subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}</div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {tabs && tabs.length > 0 && (
        <Tabs value={tabs.find(t => t.active)?.href ?? ""}>
          <TabsList aria-label="Sections">
            {tabs.map(t => <TabsTrigger key={t.href} value={t.href} nativeButton={false} render={<Link href={t.href} />}>{t.label}</TabsTrigger>)}
          </TabsList>
        </Tabs>
      )}
    </div>
  );
}
