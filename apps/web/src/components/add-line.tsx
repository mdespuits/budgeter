import { type Currency, Money } from "@budget/core";
import { Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencySelect } from "./currency-select";
import { readName } from "./fields";

export interface NewLine {
  name: string;
  minor: number;
  currency: Currency;
}

/** A row for adding a line. What was typed stays until the line is saved. */
export function AddLine({
  what,
  amountLabel,
  withCurrency = false,
  onAdd,
}: {
  what: string;
  /** Leave out for lines without an amount. */
  amountLabel?: string;
  withCurrency?: boolean;
  onAdd: (line: NewLine) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency>("USD");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    try {
      const line = {
        name: readName(name),
        currency,
        minor: amountLabel ? Money.parse(amount.trim() || "0", currency).minor : 0,
      };
      setProblem(null);
      setBusy(true);
      if (await onAdd(line)) {
        setName("");
        setAmount("");
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Not valid.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <Input
        aria-label={`New ${what} name`}
        placeholder={`New ${what}`}
        autoComplete="off"
        className="min-w-36 flex-1"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      {withCurrency && (
        <CurrencySelect label={`New ${what} currency`} value={currency} onChange={setCurrency} />
      )}
      {amountLabel && (
        <Input
          aria-label={`New ${what} ${amountLabel}`}
          placeholder={amountLabel}
          inputMode="decimal"
          autoComplete="off"
          className="w-28 text-right tabular-nums"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      )}
      <Button type="submit" variant="outline" disabled={busy}>
        <Plus /> Add
      </Button>
      {problem && (
        <span role="alert" className="w-full text-xs text-destructive">
          {problem}
        </span>
      )}
    </form>
  );
}
