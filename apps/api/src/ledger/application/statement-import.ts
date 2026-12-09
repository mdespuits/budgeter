import type { StatementSummary } from "@budget/core";
import { Account } from "../domain/account.js";
import { BankTransaction } from "../domain/bank-transaction.js";
import type { LedgerRepository } from "../domain/ledger-repository.js";
import type { StatementRow } from "../domain/statement-format.js";
import { TransactionMatcher } from "../domain/transaction-matcher.js";

interface Numbered {
  row: StatementRow;
  identity: string;
  fingerprint: string;
  occurrence: number;
}

/**
 * Template Method: the steps of every statement import, in a fixed order.
 * Subclasses decide only what happens to the new transactions.
 */
export abstract class StatementImport {
  constructor(protected readonly ledger: LedgerRepository) {}

  async run(rows: readonly StatementRow[]): Promise<StatementSummary> {
    const accounts = await this.accounts();
    const before = new Set(accounts.keys());
    const numbered = this.number(rows);
    const unknown = await this.skipKnown(numbered);
    const fresh = await this.skipSynced(unknown);
    await this.keep(fresh, numbered, accounts);
    return this.summarize(numbered, fresh, before, unknown.length - fresh.length);
  }

  /** What to do with transactions not stored yet. */
  protected abstract keep(
    fresh: Numbered[],
    all: Numbered[],
    accounts: Map<string, Account>,
  ): Promise<void>;

  private async accounts(): Promise<Map<string, Account>> {
    const all = await this.ledger.accounts();
    return new Map(
      all.map((account) => [Account.identity(account.institution, account.number), account]),
    );
  }

  /** The 1st, 2nd, 3rd identical row get occurrences 0, 1, 2. */
  private number(rows: readonly StatementRow[]): Numbered[] {
    const seen = new Map<string, number>();
    return rows.map((row) => {
      const fingerprint = BankTransaction.fingerprintOf(row, row);
      const occurrence = seen.get(fingerprint) ?? 0;
      seen.set(fingerprint, occurrence + 1);
      return {
        row,
        identity: Account.identity(row.institution, row.number),
        fingerprint,
        occurrence,
      };
    });
  }

  /**
   * Three identical coffees stored and three in the file adds none. Four in the
   * file adds one. Counting, not matching, keeps real repeats.
   */
  private async skipKnown(numbered: Numbered[]): Promise<Numbered[]> {
    const stored = new Map<string, number>();
    for (const { fingerprint } of await this.ledger.stored()) {
      stored.set(fingerprint, (stored.get(fingerprint) ?? 0) + 1);
    }
    return numbered.filter((n) => n.occurrence >= (stored.get(n.fingerprint) ?? 0));
  }

  /**
   * A bank sync may already have brought these in, with other wording and a
   * date a few days off. Those stay as the sync stored them.
   */
  private async skipSynced(unknown: Numbered[]): Promise<Numbered[]> {
    const synced = await this.ledger.syncAdded();
    if (synced.length === 0) return unknown;
    const matcher = new TransactionMatcher(
      synced.map((t) => ({
        account: Account.identity(t.account.institution, t.account.number),
        date: t.date,
        amount: t.amount,
      })),
    );
    const taken = new Set<Numbered>();
    const ordered = [...unknown].sort(
      (a, b) => a.row.date.localeCompare(b.row.date) || a.row.amount - b.row.amount,
    );
    for (const n of ordered) {
      if (matcher.claim({ account: n.identity, date: n.row.date, amount: n.row.amount }))
        taken.add(n);
    }
    return unknown.filter((n) => !taken.has(n));
  }

  private summarize(
    numbered: Numbered[],
    fresh: Numbered[],
    before: Set<string>,
    alreadySynced: number,
  ): StatementSummary {
    const dates = numbered.map((n) => n.row.date).sort();
    const added = new Set(fresh);
    const byAccount = new Map<string, StatementSummary["accounts"][number]>();
    for (const n of numbered) {
      const summary = byAccount.get(n.identity) ?? {
        institution: n.row.institution,
        number: n.row.number,
        name: n.row.accountName,
        isNew: !before.has(n.identity),
        rows: 0,
        added: 0,
      };
      summary.rows++;
      if (added.has(n)) summary.added++;
      byAccount.set(n.identity, summary);
    }
    return {
      rows: numbered.length,
      added: fresh.length,
      known: numbered.length - fresh.length - alreadySynced,
      alreadySynced,
      from: dates[0] ?? null,
      to: dates.at(-1) ?? null,
      accounts: [...byAccount.values()],
    };
  }
}

/** Counts what an import would do. Changes nothing. */
export class StatementPreview extends StatementImport {
  protected async keep(): Promise<void> {}
}

/** Stores the new transactions, creating accounts it hasn't seen. */
export class StatementSave extends StatementImport {
  protected async keep(
    fresh: Numbered[],
    all: Numbered[],
    accounts: Map<string, Account>,
  ): Promise<void> {
    // Rows come newest first, so the first one names the account.
    const named = new Set<string>();
    for (const { row, identity } of all) {
      if (named.has(identity)) continue;
      named.add(identity);
      const account = accounts.get(identity);
      if (account) {
        account.describe(row.accountName, row.accountType);
      } else {
        const created = new Account(row.institution, row.number, row.accountName, row.accountType);
        accounts.set(identity, created);
        this.ledger.add(created);
      }
    }
    for (const { row, identity, occurrence } of fresh) {
      this.ledger.add(new BankTransaction(accounts.get(identity)!, row, occurrence));
    }
    await this.ledger.flush();
  }
}
