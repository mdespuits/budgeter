import type { SyncProblem } from "@budget/core";
import { BankTransaction } from "../domain/bank-transaction.js";
import { type FeedAccount, type FeedResult, plainText } from "../domain/bank-feed.js";
import type { LedgerRepository } from "../domain/ledger-repository.js";
import { SyncedAccount } from "../domain/synced-account.js";
import { SyncedTransaction } from "../domain/synced-transaction.js";
import { TransactionMatcher } from "../domain/transaction-matcher.js";

export interface SyncCounts {
  added: number;
  matched: number;
  known: number;
  skipped: number;
}

/**
 * Stores what one fetch brought. It only ever adds: a transaction already here
 * is recorded as matched and left exactly as it is.
 */
export class BankSync {
  private readonly counts: SyncCounts = { added: 0, matched: 0, known: 0, skipped: 0 };
  private occurrences = new Map<string, number>();

  constructor(private readonly ledger: LedgerRepository) {}

  async store(
    result: FeedResult,
    today: string,
  ): Promise<{ counts: SyncCounts; problems: SyncProblem[] }> {
    const known = new Map(
      (await this.ledger.syncedAccounts()).map((a) => [`${a.connId}\u0000${a.externalId}`, a]),
    );
    for (const { fingerprint } of await this.ledger.stored()) {
      this.occurrences.set(fingerprint, (this.occurrences.get(fingerprint) ?? 0) + 1);
    }
    const claimed = await this.ledger.claimed();
    const failed = this.failures(result);

    for (const feed of result.accounts) {
      let account = known.get(`${feed.connId}\u0000${feed.externalId}`);
      if (account) {
        account.describe(feed.name, feed.institution, feed.currency);
      } else {
        account = new SyncedAccount(
          feed.connId,
          feed.externalId,
          feed.name,
          feed.institution,
          feed.currency,
        );
        this.ledger.add(account);
      }
      this.counts.skipped += feed.skipped;
      if (!account.active) continue;
      await this.take(account, feed, claimed);
      if (!failed.has(feed.externalId) && !failed.has(`conn:${feed.connId}`))
        account.advanceTo(today);
    }
    await this.ledger.flush();
    return { counts: this.counts, problems: this.problems(result) };
  }

  private async take(
    account: SyncedAccount,
    feed: FeedAccount,
    claimed: Set<number>,
  ): Promise<void> {
    const seen = await this.ledger.seen(account);
    const start = account.from ?? "0000-00-00";
    const fresh = TransactionMatcher.sorted(
      feed.transactions
        .filter((t) => t.date >= start)
        .filter((t) => {
          if (!seen.has(t.externalId)) return true;
          this.counts.known++;
          return false;
        })
        .map((t) => ({ ...t, account: "this" })),
    );
    if (fresh.length === 0) return;

    const target = account.account!;
    const existing = await this.ledger.inAccount(
      target,
      TransactionMatcher.shift(fresh[0]!.date, -TransactionMatcher.DAYS),
      TransactionMatcher.shift(fresh.at(-1)!.date, TransactionMatcher.DAYS),
    );
    const matcher = new TransactionMatcher(
      existing
        .filter((t) => !claimed.has(t.id))
        .map((t) => ({ account: "this", date: t.date, amount: t.amount, transaction: t })),
    );
    for (const incoming of fresh) {
      const match = matcher.claim(incoming);
      if (match) {
        claimed.add(match.transaction.id);
        this.ledger.add(
          new SyncedTransaction(account, incoming.externalId, match.transaction, "matched"),
        );
        this.counts.matched++;
        continue;
      }
      const fingerprint = BankTransaction.fingerprintOf(target, incoming);
      const occurrence = this.occurrences.get(fingerprint) ?? 0;
      this.occurrences.set(fingerprint, occurrence + 1);
      const transaction = new BankTransaction(target, incoming, occurrence);
      this.ledger.add(transaction);
      this.ledger.add(new SyncedTransaction(account, incoming.externalId, transaction, "added"));
      this.counts.added++;
    }
  }

  /** Accounts and connections whose listing may be incomplete, so their day isn't advanced. */
  private failures(result: FeedResult): Set<string> {
    const failed = new Set<string>();
    for (const p of result.problems) {
      if (p.accountId) failed.add(p.accountId);
      else if (p.connId) failed.add(`conn:${p.connId}`);
    }
    return failed;
  }

  private problems(result: FeedResult): SyncProblem[] {
    const names = new Map(result.accounts.map((a) => [a.externalId, a.name]));
    const connections = new Map(result.accounts.map((a) => [a.connId, a.institution]));
    return result.problems.map((p) => ({
      code: plainText(p.code, 50),
      message: plainText(p.message, 300),
      account:
        (p.accountId && names.get(p.accountId)) || (p.connId && connections.get(p.connId)) || null,
    }));
  }
}
