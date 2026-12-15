"use client";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type SelectOption = { value: string; label: string };

/** Thin wrapper over ui/select with a native-select-like API (value + onChange(string)). */
export function SelectField({ value, onChange, options, label, placeholder, className, id, disabled }: {
  value: string; onChange: (v: string) => void; options: SelectOption[]; label?: string; placeholder?: string; className?: string; id?: string; disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={v => onChange((v ?? "") as string)} items={options} disabled={disabled}>
      <SelectTrigger id={id} size="sm" aria-label={label} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
