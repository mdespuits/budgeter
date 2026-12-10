import type {
  MatchSyncedAccount,
  SyncedAccountView,
  SyncRemovalPreview,
  SyncRemovalResult,
  SyncProblem,
  SyncRunResult,
  SyncTrigger,
  SyncView,
} from "@budget/core";
import { Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError } from "../../budget/domain/errors.js";
import { Account } from "../domain/account.js";
import {
  BankFeed,
  type FeedResult,
  FeedRefusedError,
  FeedUnavailableError,
} from "../domain/bank-feed.js";
import { LedgerRepository } from "../domain/ledger-repository.js";
import { SyncClock } from "../domain/sync-clock.js";
import { SyncConnection } from "../domain/sync-connection.js";
import type { SyncedAccount } from "../domain/synced-account.js";
import { TransactionMatcher } from "../domain/transaction-matcher.js";
import { BankSync } from "./bank-sync.js";
import { SyncRemoval } from "./sync-removal.js";

/**
 * SimpleFIN returns at most 90 days per request, and warns past that. The
 * request starts a day earlier still, for the time zone.
 */
const WINDOW_DAYS = 88;
/** Bridge advises re-reading a few days, to catch transactions that post late. */
const OVERLAP_DAYS = 5;

/**
 * Facade: connecting to SimpleFIN and syncing. The request to SimpleFIN runs
 * outside any database transaction, which Turso ends after a few seconds.
 */
@Injectable()
export class SyncService {
  constructor(
    private readonly ledger: LedgerRepository,
    private readonly feed: BankFeed,
    private readonly clock: SyncClock,
  ) {}

  status(): Promise<SyncView> {
    return this.ledger.transaction((ledger) => this.view(ledger));
  }

  async connect(setupCode: string): Promise<SyncRunResult> {
    const access = await this.feed.claim(setupCode);
    await this.ledger.transaction(async (ledger) => {
      const connection = await ledger.syncConnection();
      if (connection) connection.reconnect(access);
      else ledger.add(new SyncConnection(access));
      await ledger.flush();
    });
    // Lists the accounts straight away, so they can be matched.
    return this.sync(null);
  }

  /** Forgets the key. What was synced stays, and connecting again carries on. */
  forget(): Promise<SyncView> {
    return this.ledger.transaction(async (ledger) => {
      const connection = await ledger.syncConnection();
      if (connection) ledger.remove(connection);
      await ledger.flush();
      return this.view(ledger);
    });
  }

  match(id: number, input: MatchSyncedAccount): Promise<SyncView> {
    return this.ledger.transaction(async (ledger) => {
      const synced = (await ledger.syncedAccounts()).find((a) => a.id === id);
      if (!synced) throw new NotFoundError("That bank account isn't listed any more.");
      if (input.match === "ignore") {
        synced.ignore();
      } else {
        const account =
          input.match === "new"
            ? await this.newAccount(ledger, synced)
            : await this.existing(ledger, input.match);
        const from = input.from ?? (await this.defaultStart(ledger, account));
        synced.matchTo(account, from, await ledger.hasSynced(synced));
      }
      await ledger.flush();
      return this.view(ledger);
    });
  }

  /** What removing synced transactions would take away. Changes nothing. */
  previewRemoval(account: number | null): Promise<SyncRemovalPreview> {
    return this.ledger.transaction(async (ledger) =>
      (await SyncRemoval.plan(ledger, account)).preview(),
    );
  }

  /**
   * Removes what syncs added for one bank account, or for all of them, and
   * the sync's records. Rows from Rocket Money stay exactly as they are.
   */
  removeSynced(account: number | null): Promise<SyncRemovalResult> {
    return this.ledger.transaction(async (ledger) => {
      const removal = await SyncRemoval.plan(ledger, account);
      await removal.apply(ledger);
      await ledger.flush();
      return { removed: removal.preview(), view: await this.view(ledger) };
    });
  }

  run(trigger: SyncTrigger): Promise<SyncRunResult> {
    return this.sync(SyncConnection.WAIT_MS[trigger], trigger === "manual");
  }

  /** `waitMs` null only lists the accounts, right after connecting. */
  private async sync(waitMs: number | null, loud = true): Promise<SyncRunResult> {
    const now = this.clock.now();
    const today = this.clock.today();
    const lease = await this.ledger.transaction(async (ledger) => {
      const connection = await ledger.syncConnection();
      if (!connection) return { refusal: "Connect SimpleFIN first." };
      const refusal =
        waitMs === null ? connection.beginListing(now) : connection.begin(waitMs, now);
      await ledger.flush();
      if (refusal) return { refusal };
      if (waitMs === null) return { access: connection.access, since: null, gapBefore: null };
      return { access: connection.access, ...this.window(await ledger.syncedAccounts(), today) };
    });
    if ("refusal" in lease) {
      if (loud) throw new ConflictError(lease.refusal!);
      return { ran: false, view: await this.status() };
    }

    let result: FeedResult;
    try {
      result = await this.feed.fetch(lease.access, lease.since);
    } catch (error) {
      if (!(error instanceof FeedRefusedError) && !(error instanceof FeedUnavailableError))
        throw error;
      const problem: SyncProblem = { code: "app", message: error.message, account: null };
      const view = await this.ledger.transaction(async (ledger) => {
        const connection = await ledger.syncConnection();
        // Disconnected while SimpleFIN was answering: nothing to record.
        if (!connection) return this.view(ledger);
        if (error instanceof FeedRefusedError) connection.refuse(error.reason, problem);
        else connection.finish(now, [problem], null);
        await ledger.flush();
        return this.view(ledger);
      });
      return { ran: true, view };
    }

    const view = await this.ledger.transaction(async (ledger) => {
      const connection = await ledger.syncConnection();
      // Disconnected or removed while SimpleFIN was answering: store nothing.
      if (!connection) return this.view(ledger);
      const { counts, problems } = await new BankSync(ledger).store(result, today);
      connection.finish(
        now,
        problems,
        waitMs === null
          ? null
          : {
              at: now.toISOString(),
              gapBefore: lease.gapBefore,
              ...counts,
            },
      );
      await ledger.flush();
      return this.view(ledger);
    });
    return { ran: true, view };
  }

  /** The first day to ask for: the earliest any synced account needs, within SimpleFIN's limit. */
  private window(
    accounts: SyncedAccount[],
    today: string,
  ): { since: string | null; gapBefore: string | null } {
    const starts = accounts
      .map((a) => a.windowStart((day) => TransactionMatcher.shift(day, -OVERLAP_DAYS)))
      .filter((day): day is string => day !== null)
      .sort();
    if (starts.length === 0) return { since: null, gapBefore: null };
    const limit = TransactionMatcher.shift(today, -WINDOW_DAYS);
    const earliest = starts[0]!;
    return earliest < limit
      ? { since: limit, gapBefore: limit }
      : { since: earliest, gapBefore: null };
  }

  /** Ten days before the latest transaction already here, so the two overlap and match up. */
  private async defaultStart(ledger: LedgerRepository, account: Account): Promise<string> {
    const limit = TransactionMatcher.shift(this.clock.today(), -WINDOW_DAYS);
    const last = (await ledger.accountStats()).get(account.id)?.last;
    const start = last ? TransactionMatcher.shift(last, -10) : limit;
    return start < limit ? limit : start;
  }

  private async existing(ledger: LedgerRepository, id: number): Promise<Account> {
    const account = (await ledger.accounts()).find((a) => a.id === id);
    if (!account) throw new NotFoundError("That account isn't here any more.");
    return account;
  }

  private async newAccount(ledger: LedgerRepository, synced: SyncedAccount): Promise<Account> {
    // The last four digits in the name, as banks show them; otherwise the end of SimpleFIN's id.
    const number = SyncService.lastDigits(synced.name) ?? synced.externalId.slice(-4);
    const institution = synced.institution.slice(0, 100);
    const taken = (await ledger.accounts()).find(
      (a) => Account.identity(a.institution, a.number) === Account.identity(institution, number),
    );
    if (taken) {
      throw new ConflictError(
        `${taken.name} ••${taken.number} is already here. Match to it instead.`,
      );
    }
    const account = new Account(institution, number, synced.name.slice(0, 200), "");
    ledger.add(account);
    return account;
  }

  private async view(ledger: LedgerRepository): Promise<SyncView> {
    const connection = await ledger.syncConnection();
    const accounts = await ledger.accounts();
    const synced = await ledger.syncedAccounts();
    const views: SyncedAccountView[] = [];
    for (const a of synced) {
      const linked = a.account;
      views.push({
        id: a.id,
        name: a.name,
        institution: a.institution,
        currency: a.currency,
        usable: a.usable,
        state: a.isIgnored ? "ignored" : !linked ? "unmatched" : "matched",
        account: linked && { id: linked.id, label: `${linked.name} ••${linked.number}` },
        suggestion: linked ? null : SyncService.suggest(a, accounts),
        from: a.from,
        syncedThrough: a.syncedThrough,
        locked: await ledger.hasSynced(a),
      });
    }
    return {
      status: connection?.status ?? null,
      lastAttemptAt: connection?.lastStartedAt ?? null,
      lastSyncedAt: connection?.summary?.at ?? null,
      problems: connection?.problems ?? [],
      summary: connection?.summary ?? null,
      accounts: views.sort(
        (x, y) => x.institution.localeCompare(y.institution) || x.name.localeCompare(y.name),
      ),
    };
  }

  /** The one account here whose number ends with the same last four digits. */
  private static suggest(synced: SyncedAccount, accounts: Account[]): number | null {
    const digits = SyncService.lastDigits(synced.name);
    if (!digits || !synced.usable) return null;
    const found = accounts.filter((a) => a.number.endsWith(digits) || a.name.includes(digits));
    return found.length === 1 ? found[0]!.id : null;
  }

  private static lastDigits(name: string): string | null {
    return /(\d{4})\D*$/.exec(name)?.[1] ?? null;
  }
}
