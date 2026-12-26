"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/app/select-field";
import { PageHeader } from "@/components/app/page-header";
import { SETTINGS_SECTIONS } from "@/components/settings/settings-sections";
import { accountUnsaved, flushAccount } from "@/lib/store";

// typing fields only: switches and buttons wait for the delay, so several clicks make one save
const TEXT_FIELD = "input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, [contenteditable=true]";
const jump = (id: string) => document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: "smooth" });
const saveOnExit = (e: React.FocusEvent) => { if (e.target.matches(TEXT_FIELD)) void flushAccount(); };

export default function SettingsPage() {
  // leaving the page: send what is still waiting right away (the store shows the toast)
  useEffect(() => () => { if (accountUnsaved()) void flushAccount(); }, []);
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const list = SETTINGS_SECTIONS.filter(s => !t || (s.title + " " + s.keywords).toLowerCase().includes(t));
  return (
    <div className="mx-auto max-w-3xl space-y-4" onBlur={saveOnExit}>
      <PageHeader title="Settings" actions={<Input aria-label="Search settings" placeholder="Search settings" className="w-56" value={q} onChange={e => setQ(e.target.value)} />} />
      <SelectField className="w-full md:hidden" label="Jump to section" placeholder="Jump to section" value="" onChange={jump} options={SETTINGS_SECTIONS.map(s => ({ value: s.id, label: s.title }))} />
      <div className="flex flex-wrap gap-1.5 max-md:hidden">
        {SETTINGS_SECTIONS.map(s => (
          <Button key={s.id} type="button" size="xs" variant="outline" onClick={() => jump(s.id)}>{s.title}</Button>
        ))}
      </div>
      {list.length === 0 && <p className="text-sm text-muted-foreground">No settings match.</p>}
      {list.map(s => <s.C key={s.id} />)}
    </div>
  );
}
