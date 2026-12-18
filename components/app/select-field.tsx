"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type SelectOption = { value: string; label: string };

/** Thin wrapper over ui/select with a native-select-like API (value + onChange(string)). */
export function SelectField({ value, onChange, options, label, placeholder, className, id, disabled }: {
  value: string; onChange: (v: string) => void; options: SelectOption[]; label?: string; placeholder?: string; className?: string; id?: string; disabled?: boolean;
}) {
  // Controlled open state: picking an option always closes the list, whatever re-renders happen meanwhile.
  const [open, setOpen] = useState(false);
  return (
    <Select open={open} onOpenChange={setOpen} value={value} onValueChange={v => { onChange((v ?? "") as string); setOpen(false); }} items={options} disabled={disabled}>
      <SelectTrigger id={id} size="sm" aria-label={label} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
