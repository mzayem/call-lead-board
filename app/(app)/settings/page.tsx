"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/app/page-header";
import { SETTINGS_SECTIONS } from "@/components/settings/settings-sections";

export default function SettingsPage() {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const list = SETTINGS_SECTIONS.filter(s => !t || (s.title + " " + s.keywords).toLowerCase().includes(t));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Settings" actions={<Input aria-label="Search settings" placeholder="Search settings" className="w-56" value={q} onChange={e => setQ(e.target.value)} />} />
      <div className="flex flex-wrap gap-1.5">
        {SETTINGS_SECTIONS.map(s => (
          <Button key={s.id} type="button" size="xs" variant="outline" onClick={() => document.getElementById(`sec-${s.id}`)?.scrollIntoView({ behavior: "smooth" })}>{s.title}</Button>
        ))}
      </div>
      {list.length === 0 && <p className="text-sm text-muted-foreground">No settings match.</p>}
      {list.map(s => <s.C key={s.id} />)}
    </div>
  );
}
