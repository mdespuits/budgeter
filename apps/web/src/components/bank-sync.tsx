import type { SyncedAccountView, SyncRemovalPreview, SyncSummary, SyncView } from "@budget/core";
import { RefreshCw, Trash2, Unplug } from "lucide-react";
import { useEffect, useState } from "react";
import { CardHeading } from "@/components/card-heading";
import { Confirm } from "@/components/confirm";
import { ErrorBanner } from "@/components/error-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useApp, useObservable } from "@/lib/app-context";

const BRIDGE = "https://bridge.simplefin.org/simplefin/create";

/** Connecting SimpleFIN, matching its accounts to the ones here, and syncing. */
export function BankSync() {
  const { sync, stores } = useApp();
  const { view, busy, error, removed } = useObservable(sync);
  useEffect(() => void sync.load(), [sync]);
  useEffect(() => void stores.accounts.load(), [stores]);
  const connected = view?.status != null;

  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardHeading icon={RefreshCw} tone="teal" title="Bank sync">
          {connected && (
            <Button size="sm" disabled={busy} onClick={() => sync.syncNow()}>
              <RefreshCw /> Sync now
            </Button>
          )}
        </CardHeading>
      </CardHeader>
      <CardContent className="grid gap-4 px-5 text-sm">
        {error && <ErrorBanner text={error} onDismiss={() => sync.dismissError()} />}
        {view && !connected && <Connect busy={busy} />}
        {view && connected && <Connected view={view} busy={busy} />}
        {view && view.accounts.some((a) => a.locked) && <RemoveSynced view={view} busy={busy} />}
        {removed && <Removed removed={removed} />}
      </CardContent>
    </Card>
  );
}

function Connect({ busy, again = false }: { busy: boolean; again?: boolean }) {
  const { sync } = useApp();
  const [code, setCode] = useState("");
  return (
    <form
      className="grid justify-items-start gap-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await sync.connect(code)) setCode("");
      }}
    >
      {!again && (
        <p className="text-muted-foreground">
          Brings in your bank transactions every day through{" "}
          <a className="underline" href={BRIDGE} target="_blank" rel="noreferrer">
            SimpleFIN Bridge
          </a>{" "}
          ($15 a year). Connect your banks there, create a setup code for this app, and paste it
          here. The sync only adds transactions: ones already here from Rocket Money are left as
          they are and never doubled.
        </p>
      )}
      <div className="flex w-full flex-wrap gap-2">
        <Input
          aria-label="SimpleFIN setup code"
          placeholder="Paste the setup code"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 basis-60 font-mono text-xs"
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
        <Button type="submit" disabled={busy || code.trim() === ""}>
          {again ? "Reconnect" : "Connect"}
        </Button>
      </div>
    </form>
  );
}

function Connected({ view, busy }: { view: SyncView; busy: boolean }) {
  const { sync } = useApp();
  const waiting = view.accounts.filter((a) => a.state === "unmatched" && a.usable).length;
  return (
    <>
      {view.status !== "connected" && (
        <div className="grid gap-2 rounded-xl border border-destructive/50 p-3">
          <p className="font-medium text-destructive">
            {view.status === "unpaid"
              ? "SimpleFIN says payment is due."
              : "SimpleFIN no longer accepts this connection."}
          </p>
          <p className="text-muted-foreground">
            {view.status === "unpaid"
              ? "Renew at SimpleFIN Bridge, then paste a new setup code."
              : "Create a new setup code at SimpleFIN Bridge and paste it here."}
          </p>
          <Connect busy={busy} again />
        </div>
      )}
      <LastSync view={view} />
      {view.problems.length > 0 && view.status === "connected" && (
        <ul className="grid gap-1 rounded-xl border border-destructive/50 p-3 text-destructive">
          {view.problems.map((p, i) => (
            <li key={i}>
              {p.account ? `${p.account}: ` : ""}
              {p.message}
            </li>
          ))}
        </ul>
      )}
      {waiting > 0 && (
        <p className="font-medium">
          Say which account each bank account is. Nothing is synced for an account until you do.
        </p>
      )}
      {view.accounts.length > 0 && (
        <ul className="grid min-w-0 gap-2">
          {view.accounts.map((a) => (
            <AccountRow
              key={`${a.id}-${a.state}-${a.account?.id}-${a.from}`}
              synced={a}
              busy={busy}
            />
          ))}
        </ul>
      )}
      <Confirm
        title="Disconnect SimpleFIN?"
        text="Syncing stops and this app forgets its key. Transactions already synced stay; Remove synced transactions takes them out. Also delete the app in SimpleFIN Bridge so the key can't be used."
        action="Disconnect"
        onConfirm={() => sync.disconnect()}
      >
        <Button variant="outline" size="sm" className="justify-self-start" disabled={busy}>
          <Unplug /> Disconnect
        </Button>
      </Confirm>
    </>
  );
}

function LastSync({ view }: { view: SyncView }) {
  if (!view.summary) {
    return <p className="text-muted-foreground">Not synced yet.</p>;
  }
  return (
    <div className="grid gap-1">
      <p>
        Last synced {new Date(view.summary.at).toLocaleString()}: {describe(view.summary)}
      </p>
      {view.summary.gapBefore && (
        <p className="text-muted-foreground">
          SimpleFIN gives 90 days at a time, so transactions before {view.summary.gapBefore} weren't
          fetched. Import a Rocket Money export for that period.
        </p>
      )}
    </div>
  );
}

export function describe(summary: SyncSummary): string {
  const parts = [`${summary.added} added`];
  if (summary.matched) parts.push(`${summary.matched} already here from Rocket Money`);
  if (summary.skipped) parts.push(`${summary.skipped} pending or skipped`);
  return `${parts.join(", ")}.`;
}

function AccountRow({ synced, busy }: { synced: SyncedAccountView; busy: boolean }) {
  const { sync, stores } = useApp();
  const { accounts } = useObservable(stores.accounts);
  const current =
    synced.state === "ignored" ? "ignore" : synced.account ? String(synced.account.id) : "";
  const [choice, setChoice] = useState(
    current || (synced.suggestion ? String(synced.suggestion) : ""),
  );
  const [from, setFrom] = useState(synced.from ?? "");
  const changed = choice !== current || (choice !== "ignore" && from !== (synced.from ?? ""));
  const title = (
    <span className="font-medium">
      {synced.name} <span className="text-muted-foreground">· {synced.institution}</span>
    </span>
  );

  if (!synced.usable) {
    return (
      <li className="grid gap-0.5 rounded-xl border px-4 py-3">
        {title}
        <span className="text-xs text-muted-foreground">
          In {synced.currency}. Only dollar accounts can be synced.
        </span>
      </li>
    );
  }
  return (
    <li className="grid min-w-0 gap-2 rounded-xl border px-4 py-3">
      {title}
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={`Account here for ${synced.name}`}
          className="h-8 max-w-full min-w-0 truncate rounded-full border bg-card px-3 text-xs"
          value={choice}
          disabled={busy}
          onChange={(event) => setChoice(event.target.value)}
        >
          {current === "" && <option value="">Choose an account…</option>}
          {accounts
            .filter((a) => !synced.locked || String(a.id) === current)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ••{a.number}
                {String(a.id) === String(synced.suggestion) ? " (suggested)" : ""}
              </option>
            ))}
          {!synced.locked && <option value="new">New account</option>}
          <option value="ignore">Don't sync</option>
        </select>
        {choice !== "ignore" && choice !== "" && (
          <label className="flex items-center gap-1 text-xs text-muted-foreground">
            From
            <Input
              type="date"
              aria-label={`Sync ${synced.name} from`}
              className="h-8 w-36 text-xs"
              value={from}
              disabled={busy || synced.locked}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
        )}
        {changed && choice !== "" && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              sync.match(synced.id, {
                match: choice === "ignore" || choice === "new" ? choice : Number(choice),
                ...(from && choice !== "ignore" && !synced.locked ? { from } : {}),
              })
            }
          >
            Save
          </Button>
        )}
      </div>
      <span className="text-xs text-muted-foreground">
        {synced.state === "unmatched"
          ? "Not synced until you choose."
          : synced.state === "ignored"
            ? "Not synced."
            : synced.syncedThrough
              ? `Synced through ${synced.syncedThrough}.`
              : `Syncs from ${synced.from} at the next sync.`}
      </span>
    </li>
  );
}

/** Taking synced transactions back out: choose, see what goes, confirm. */
function RemoveSynced({ view, busy }: { view: SyncView; busy: boolean }) {
  const { sync } = useApp();
  const { removal } = useObservable(sync);
  const stored = view.accounts.filter((a) => a.locked);
  const [choice, setChoice] = useState("all");
  const account = choice === "all" ? null : Number(choice);
  const preview = removal && removal.account === account ? removal.preview : null;

  return (
    <section className="grid min-w-0 gap-3 rounded-xl border p-3">
      <h3 className="font-medium">Remove synced transactions</h3>
      <p className="text-muted-foreground">
        Takes out the transactions bank sync added, and anything learned from them. Transactions
        from Rocket Money stay exactly as they are. Removing everything also disconnects SimpleFIN.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Synced transactions to remove"
          className="h-8 max-w-full min-w-0 truncate rounded-full border bg-card px-3 text-xs"
          value={choice}
          disabled={busy}
          onChange={(event) => {
            setChoice(event.target.value);
            sync.cancelRemoval();
          }}
        >
          <option value="all">Every synced account</option>
          {stored.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {a.institution}
            </option>
          ))}
        </select>
        {!preview && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => sync.previewRemoval(account)}
          >
            Check what goes
          </Button>
        )}
      </div>
      {preview && (
        <div className="grid justify-items-start gap-2">
          <PreviewText preview={preview} />
          {preview.transactions === 0 && !preview.disconnects ? (
            <Button variant="outline" size="sm" onClick={() => sync.cancelRemoval()}>
              Cancel
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Confirm
                title={`Remove ${count(preview.transactions)}?`}
                text={`This can't be undone here. ${
                  preview.linked > 0
                    ? `Budget lines in ${preview.months.join(", ")} will show less spent. `
                    : ""
                }You can bring the same transactions back later with a Rocket Money import or another bank sync.`}
                action="Remove"
                onConfirm={() => sync.removeSynced()}
              >
                <Button variant="destructive" size="sm" disabled={busy}>
                  <Trash2 /> Remove {count(preview.transactions)}
                </Button>
              </Confirm>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => sync.cancelRemoval()}
              >
                Cancel
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function PreviewText({ preview }: { preview: SyncRemovalPreview }) {
  const parts: string[] = [];
  if (preview.linked > 0) {
    parts.push(`${preview.linked} counted in budget lines (${preview.months.join(", ")})`);
  }
  if (preview.withdrawals > 0) {
    parts.push(
      `${preview.withdrawals} cash ${preview.withdrawals === 1 ? "withdrawal" : "withdrawals"}, lowering cash on hand`,
    );
  }
  return (
    <ul className="grid list-disc gap-1 pl-5">
      <li>
        {count(preview.transactions)} added by bank sync
        {parts.length > 0 ? `: ${parts.join("; ")}` : ""}.
      </li>
      {preview.rules > 0 && (
        <li>
          {preview.rules} linking {preview.rules === 1 ? "suggestion" : "suggestions"} learned only
          from them.
        </li>
      )}
      {preview.accounts.length > 0 && <li>Accounts left empty: {preview.accounts.join(", ")}.</li>}
      {preview.disconnects && <li>SimpleFIN is disconnected and its key forgotten.</li>}
    </ul>
  );
}

function Removed({ removed }: { removed: SyncRemovalPreview }) {
  return (
    <p role="status" className="rounded-xl border p-3">
      Removed {count(removed.transactions)}
      {removed.rules > 0
        ? ` and ${removed.rules} learned ${removed.rules === 1 ? "suggestion" : "suggestions"}`
        : ""}
      .
      {removed.disconnects
        ? " SimpleFIN is disconnected; also delete this app in SimpleFIN Bridge."
        : ""}
    </p>
  );
}

function count(transactions: number): string {
  return `${transactions} ${transactions === 1 ? "transaction" : "transactions"}`;
}
