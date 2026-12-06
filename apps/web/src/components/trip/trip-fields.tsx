import { Money } from "@budget/core";
import type { ReactNode } from "react";
import { EditableText } from "@/components/editable-text";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TripPlan } from "@/trip/trip-plan";

/** Applies one change to the trip being shown. */
export type TripEdit = (change: (trip: TripPlan) => TripPlan) => void;

/** A small caption above a control. */
export function Field({
  text,
  className = "",
  children,
}: {
  text: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`grid min-w-0 grid-cols-1 gap-1 self-start ${className}`}>
      <span className="text-xs text-muted-foreground">{text}</span>
      {children}
    </div>
  );
}

export function UsdField({
  label,
  minor,
  onSave,
}: {
  label: string;
  minor: number;
  onSave: (minor: number) => void;
}) {
  return (
    <EditableText
      numeric
      label={label}
      prefix="US$"
      text={Money.of(minor, "USD").formatPlain()}
      parse={(typed) => readUsd(typed)}
      onSave={onSave}
    />
  );
}

/** Empty means "not given": the default, if there is one, shows greyed in the box. */
export function OptionalUsdField({
  label,
  minor,
  fallback,
  onSave,
}: {
  label: string;
  minor: number | null;
  /** Shown greyed when empty. Null shows nothing. */
  fallback: number | null;
  onSave: (minor: number | null) => void;
}) {
  return (
    <EditableText
      numeric
      label={label}
      prefix="US$"
      placeholder={fallback === null ? undefined : Money.of(fallback, "USD").formatPlain()}
      text={minor === null ? "" : Money.of(minor, "USD").formatPlain()}
      parse={(typed) => (typed.trim() === "" ? null : readUsd(typed))}
      onSave={onSave}
    />
  );
}

export function WholeField({
  label,
  value,
  max,
  onSave,
}: {
  label: string;
  value: number;
  max: number;
  onSave: (value: number) => void;
}) {
  return (
    <EditableText
      numeric
      label={label}
      text={value.toLocaleString("en-US")}
      parse={(typed) => readWhole(typed, max)}
      onSave={onSave}
    />
  );
}

export function TextField({
  label,
  text,
  placeholder,
  onSave,
  required = false,
}: {
  label: string;
  text: string;
  placeholder?: string;
  onSave: (text: string) => void;
  required?: boolean;
}) {
  return (
    <EditableText
      label={label}
      text={text}
      placeholder={placeholder}
      parse={(typed) => {
        const clean = typed.trim();
        if (required && !clean) throw new Error("Enter a name.");
        if (clean.length > 80) throw new Error("Use 80 characters or fewer.");
        return clean;
      }}
      onSave={onSave}
    />
  );
}

export function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex h-9 items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="size-4 accent-primary"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "w-full",
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([option, text]) => (
          <SelectItem key={option} value={option}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function readUsd(typed: string): number {
  const minor = Money.parse(typed, "USD").minor;
  if (minor > 10_000_000) throw new Error("Use $100,000 or less.");
  return minor;
}

export function readWhole(typed: string, max: number): number {
  const clean = typed.trim().replaceAll(",", "");
  if (!/^\d+$/.test(clean)) throw new Error("Enter a whole number.");
  const value = Number(clean);
  if (value > max) throw new Error(`Use ${max.toLocaleString("en-US")} or less.`);
  return value;
}

/** "22.5" → 225. */
export function readTenths(typed: string): number {
  const match = /^(\d{1,3})(?:\.(\d))?$/.exec(typed.trim());
  if (!match) throw new Error("Enter a number like 22.5.");
  return Number(match[1]) * 10 + Number(match[2] ?? 0);
}
