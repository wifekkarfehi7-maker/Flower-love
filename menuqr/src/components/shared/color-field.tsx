"use client";

import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/misc";

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/**
 * A swatch and the hex beside it: the swatch for choosing by eye, the text
 * for pasting a brand colour exactly. `fallback` is what the swatch shows
 * while the text is mid-edit and not yet a colour.
 */
export function ColorField({
  label,
  value,
  onChange,
  disabled,
  error,
  fallback = "#0f766e",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  error?: string;
  fallback?: string;
}) {
  return (
    <Field label={label} error={error}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={HEX_COLOR.test(value) ? value : fallback}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-label={label}
          className="size-10 shrink-0 cursor-pointer rounded-md border border-input bg-card p-1"
        />
        <Input
          value={value}
          dir="ltr"
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          className="font-mono text-sm uppercase"
        />
      </div>
    </Field>
  );
}
