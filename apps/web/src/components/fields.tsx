import { type Currency, Money } from "@budget/core";
import { EditableText } from "./editable-text";

export function MoneyField({
  label,
  minor,
  currency,
  onSave,
}: {
  label: string;
  minor: number;
  currency: Currency;
  onSave: (minor: number) => void;
}) {
  return (
    <EditableText
      numeric
      label={label}
      prefix={currency === "USD" ? "US$" : "MX$"}
      text={Money.of(minor, currency).formatPlain()}
      parse={(typed) => Money.parse(typed, currency).minor}
      onSave={onSave}
    />
  );
}

export function NameField({
  label,
  name,
  onSave,
  className,
}: {
  label: string;
  name: string;
  onSave: (name: string) => void;
  className?: string;
}) {
  return (
    <EditableText
      label={label}
      text={name}
      parse={readName}
      onSave={onSave}
      className={className}
    />
  );
}

export function readName(typed: string): string {
  const name = typed.trim();
  if (!name) throw new Error("Enter a name.");
  if (name.length > 80) throw new Error("Use 80 characters or fewer.");
  return name;
}

/** Amounts below zero are red and keep their minus sign. */
export function Amount({ minor, currency }: { minor: number; currency: Currency }) {
  return (
    <span className={`tabular-nums ${minor < 0 ? "font-medium text-destructive" : ""}`}>
      {Money.of(minor, currency).format()}
    </span>
  );
}
