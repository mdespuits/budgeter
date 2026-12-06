import { useState } from "react";
import { Input } from "@/components/ui/input";

/**
 * A box that saves on blur or Enter and goes back on Escape. `parse` throws to
 * refuse what was typed. The text stays, with the reason, until it is fixed.
 */
export function EditableText<T>({
  label,
  text,
  parse,
  onSave,
  prefix,
  className = "",
  numeric = false,
  placeholder,
}: {
  label: string;
  text: string;
  parse: (typed: string) => T;
  onSave: (value: T) => void;
  prefix?: string;
  className?: string;
  numeric?: boolean;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const reset = () => {
    setDraft(null);
    setProblem(null);
  };
  const save = () => {
    if (draft === null || draft === text) return reset();
    try {
      onSave(parse(draft));
      reset();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Not valid.");
    }
  };

  return (
    <span className={`relative block ${className}`}>
      {prefix && (
        <span className="pointer-events-none absolute top-2.5 left-2.5 text-xs text-muted-foreground">
          {prefix}
        </span>
      )}
      <Input
        aria-label={label}
        aria-invalid={problem !== null}
        inputMode={numeric ? "decimal" : undefined}
        autoComplete="off"
        placeholder={placeholder}
        className={numeric ? `text-right tabular-nums ${prefix ? "pl-11" : ""}` : ""}
        value={draft ?? text}
        onFocus={(e) => numeric && e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          setProblem(null);
        }}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") reset();
        }}
      />
      {problem && (
        <span role="alert" className="mt-1 block text-xs text-destructive">
          {problem}
        </span>
      )}
    </span>
  );
}
