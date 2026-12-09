import type { StatementSummary } from "@budget/core";
import { ReceiptText, Upload } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { CardHeading } from "@/components/card-heading";
import { ErrorBanner } from "@/components/error-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useApp, useObservable } from "@/lib/app-context";

export function StatementImport() {
  const { statements } = useApp();
  const { busy, error, preview, result } = useObservable(statements);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => () => statements.reset(), [statements]);

  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardHeading icon={ReceiptText} tone="green" title="Import transactions" />
      </CardHeader>
      <CardContent className="grid justify-items-start gap-3 px-5">
        <p className="text-sm text-muted-foreground">
          Choose a Rocket Money export (Settings → Export transactions). Import the full export
          every time: transactions already here are skipped, and real repeats, like two identical
          coffees on one day, are kept.
        </p>
        {error && <ErrorBanner text={error} onDismiss={() => statements.dismissError()} />}
        <input
          ref={picker}
          type="file"
          accept=".csv,text/csv"
          aria-label="Rocket Money export"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void statements.choose(file);
          }}
        />
        <Button variant="outline" disabled={busy} onClick={() => picker.current?.click()}>
          <Upload /> Choose CSV
        </Button>
        {busy && <p className="text-sm text-muted-foreground">Reading…</p>}
        {preview && (
          <div className="grid w-full justify-items-start gap-3 border-t pt-3 text-sm">
            <Summary summary={preview} verb="will be added" />
            <div className="flex gap-2">
              <Button disabled={busy || preview.added === 0} onClick={() => statements.import()}>
                Import {preview.added} transactions
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => statements.reset()}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        {result && (
          <div role="status" className="grid gap-2 text-sm">
            <p className="font-medium">Import finished.</p>
            <Summary summary={result} verb="added" />
            {result.to && (
              <Link className="underline" to={`/transactions?period=${result.to.slice(0, 7)}`}>
                Link them to your budget
              </Link>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Summary({ summary, verb }: { summary: StatementSummary; verb: string }) {
  return (
    <>
      <p>
        {summary.rows} transactions from {summary.from} to {summary.to}: {summary.added} {verb},{" "}
        {summary.known} already here
        {summary.alreadySynced ? `, ${summary.alreadySynced} already synced from your bank` : ""}.
      </p>
      <ul className="grid gap-1">
        {summary.accounts.map((a) => (
          <li key={`${a.institution}-${a.number}`}>
            {a.name} ••{a.number} ({a.institution}){a.isNew ? ", new account" : ""}: {a.added} of{" "}
            {a.rows}
          </li>
        ))}
      </ul>
    </>
  );
}
