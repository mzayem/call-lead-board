import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

// The one on/off button. Every filter, tag and mode switch uses it, so "selected" looks the same everywhere.
export function Chip({
  active,
  size = "xs",
  ...props
}: Omit<ComponentProps<typeof Button>, "variant"> & { active: boolean }) {
  return (
    <Button
      type="button"
      size={size}
      variant={active ? "default" : "outline"}
      aria-pressed={active}
      {...props}
    />
  );
}
