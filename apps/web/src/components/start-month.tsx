import { ExchangeRate, type Period } from "@budget/core";
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApp } from "@/lib/app-context";
import type { BudgetStore } from "@/state/budget-store";
import { CopyFromCommand, CreateMonthCommand } from "@/state/commands/structure-commands";

export function StartMonth({
  period,
  store,
  exists,
}: {
  period: Period;
  store: BudgetStore;
  /** The month is there but has nothing in it, so only copying is offered. */
  exists: boolean;
}) {
  const { stores } = useApp();
  const previous = period.previous();
  const [canCopy, setCanCopy] = useState(false);
  const [rate, setRate] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const previousText = previous.toString();

  useEffect(() => {
    let current = true;
    stores.hasMonth(previousText).then(
      (found) => current && setCanCopy(found),
      () => current && setCanCopy(false),
    );
    return () => {
      current = false;
    };
  }, [stores, previousText]);

  const create = (event: FormEvent) => {
    event.preventDefault();
    try {
      const { scaled } = ExchangeRate.parse(rate);
      setProblem(null);
      void store.run(new CreateMonthCommand(period.toString(), scaled));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Not valid.");
    }
  };

  if (exists && !canCopy) return null;
  return (
    <Card className="gap-4 p-5">
      {!exists && <p className="font-display text-3xl">{period.label()} has no budget yet.</p>}
      {canCopy && (
        <div className="grid justify-items-start gap-1">
          <Button onClick={() => store.run(new CopyFromCommand(previousText))}>
            Copy from {previous.label()}
          </Button>
          <p className="text-sm text-muted-foreground">
            Brings the exchange rate, income, categories and assigned amounts. Actuals start at 0.
          </p>
        </div>
      )}
      {!exists && (
        <form onSubmit={create} className="grid justify-items-start gap-2">
          <Label htmlFor="new-rate">Exchange rate: pesos per 1 USD</Label>
          <div className="flex gap-2">
            <Input
              id="new-rate"
              inputMode="decimal"
              autoComplete="off"
              className="w-32"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
            <Button type="submit" variant="outline">
              Start empty
            </Button>
          </div>
          {problem && (
            <span role="alert" className="text-xs text-destructive">
              {problem}
            </span>
          )}
        </form>
      )}
    </Card>
  );
}
