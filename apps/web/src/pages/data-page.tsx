import { type ImportPreview, type ImportResult, Period } from "@budget/core";
import { Download, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Confirm } from "@/components/confirm";
import { ErrorBanner } from "@/components/error-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useApp, useObservable } from "@/lib/app-context";

export function DataPage() {
  const { transfer, stores, session } = useApp();
  const { canSignOut } = useObservable(session);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const { busy, error, preview, replace, result } = useObservable(transfer);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => () => transfer.reset(), [transfer]);

  return (
    <>
      <h1 className="text-xl font-semibold">Your data</h1>
      {error && <ErrorBanner text={error} onDismiss={() => transfer.dismissError()} />}
      <Card className="gap-3 py-4 shadow-none">
        <CardHeader className="px-4">
          <CardTitle>Export</CardTitle>
        </CardHeader>
        <CardContent className="grid justify-items-start gap-3 px-4">
          <p className="text-sm text-muted-foreground">
            Saves every month to one file. It is not encrypted, so keep it somewhere private.
          </p>
          <Button disabled={busy} onClick={() => transfer.export()}>
            <Download /> Export everything
          </Button>
        </CardContent>
      </Card>
      <Card className="gap-3 py-4 shadow-none">
        <CardHeader className="px-4">
          <CardTitle>Import</CardTitle>
        </CardHeader>
        <CardContent className="grid justify-items-start gap-3 px-4">
          <p className="text-sm text-muted-foreground">
            Choose a file exported from here. You see what it will do before anything changes.
          </p>
          <input
            ref={picker}
            type="file"
            accept=".json,application/json"
            aria-label="Export file"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              // So choosing the same file again still counts as a change.
              event.target.value = "";
              if (file) void transfer.choose(file);
            }}
          />
          <Button variant="outline" disabled={busy} onClick={() => picker.current?.click()}>
            <Upload /> Choose file
          </Button>
          {preview && <Review preview={preview} replace={replace} busy={busy} />}
          {result && <Outcome result={result} />}
        </CardContent>
      </Card>
      {canSignOut && (
        <div className="grid justify-items-start gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              await stores.settled();
              // A full reload drops everything this page was holding.
              if (await session.signOut()) location.assign("/");
              else setSignOutFailed(true);
            }}
          >
            Sign out
          </Button>
          {signOutFailed && (
            <p role="alert" className="text-sm text-destructive">
              Couldn't sign out. Try again.
            </p>
          )}
        </div>
      )}
    </>
  );
}

function Review({
  preview,
  replace,
  busy,
}: {
  preview: ImportPreview;
  replace: string[];
  busy: boolean;
}) {
  const { transfer } = useApp();
  const count = preview.added.length + replace.length;
  const button = (
    <Button disabled={busy || count === 0} onClick={replace.length ? undefined : run}>
      Import {months(count)}
    </Button>
  );

  function run() {
    void transfer.import();
  }

  return (
    <div className="grid w-full justify-items-start gap-3 border-t pt-3 text-sm">
      {preview.added.length > 0 && <p>Will be added: {labels(preview.added)}</p>}
      {preview.added.length + preview.existing.length === 0 && <p>This file has no months.</p>}
      {preview.existing.length > 0 && (
        <fieldset className="grid gap-1">
          <legend className="mb-1">
            Already here, and kept as they are unless you tick them to replace:
          </legend>
          {preview.existing.map((period) => (
            <label key={period} className="flex items-center gap-2 py-1">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                disabled={busy}
                checked={replace.includes(period)}
                onChange={(event) => transfer.setReplace(period, event.target.checked)}
              />
              Replace {Period.parse(period).label()}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex gap-2">
        {replace.length > 0 ? (
          <Confirm
            title={`Replace ${months(replace.length)}?`}
            text={`Everything now in ${labels(replace)} will be deleted and replaced by the file. This can't be undone. Export first if you might want it back.`}
            action="Replace"
            onConfirm={run}
          >
            {button}
          </Confirm>
        ) : (
          button
        )}
        <Button variant="ghost" disabled={busy} onClick={() => transfer.reset()}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Outcome({ result }: { result: ImportResult }) {
  return (
    <div role="status" className="grid gap-1 text-sm">
      <p className="font-medium">Import finished.</p>
      {result.added.length > 0 && <p>Added: {labels(result.added)}</p>}
      {result.replaced.length > 0 && <p>Replaced: {labels(result.replaced)}</p>}
      {result.kept.length > 0 && <p>Kept as they were: {labels(result.kept)}</p>}
    </div>
  );
}

function months(count: number): string {
  return `${count} ${count === 1 ? "month" : "months"}`;
}

function labels(periods: string[]): string {
  return periods.map((period) => Period.parse(period).label()).join(", ");
}
