import type { SyncRemovalPreview } from "@budget/core";
import { NotFoundError } from "../../budget/domain/errors.js";
import type { Account } from "../domain/account.js";
import type { BankTransaction } from "../domain/bank-transaction.js";
import type { LedgerRepository } from "../domain/ledger-repository.js";
import { LinkRule, type RuleKind } from "../domain/link-rule.js";
import type { SyncedAccount } from "../domain/synced-account.js";
import type { SyncedTransaction } from "../domain/synced-transaction.js";

/**
 * Taking synced data back out, for one bank account or all of them. Only the
 * transactions a sync added go: rows from Rocket Money that a sync matched stay
 * exactly as they are. The sync's records go as well, so a later sync, from
 * SimpleFIN or another feed, treats everything here as new to match.
 */
export class SyncRemoval {
  private constructor(
    private readonly synced: SyncedAccount[],
    private readonly records: SyncedTransaction[],
    private readonly added: BankTransaction[],
    private readonly rules: LinkRule[],
    private readonly emptied: Account[],
    private readonly everything: boolean,
  ) {}

  /** `accountId` is a synced account's id; null means every synced account. */
  static async plan(ledger: LedgerRepository, accountId: number | null): Promise<SyncRemoval> {
    const all = await ledger.syncedAccounts();
    const synced = accountId === null ? all : all.filter((a) => a.id === accountId);
    if (accountId !== null && synced.length === 0) {
      throw new NotFoundError("That bank account isn't listed any more.");
    }
    const records = await ledger.syncRecords(synced);
    const added = records
      .filter((r) => r.outcome === "added" && r.transaction)
      .map((r) => r.transaction!);
    const gone = new Set(added.map((t) => t.id));
    const remaining = (await ledger.all()).filter((t) => !gone.has(t.id));
    return new SyncRemoval(
      synced,
      records,
      added,
      SyncRemoval.learnedOnlyFrom(added, remaining, await ledger.rules()),
      await SyncRemoval.emptied(ledger, synced, all, added),
      accountId === null,
    );
  }

  preview(): SyncRemovalPreview {
    const linked = this.added.filter((t) => {
      const kind = t.link?.kind;
      return kind === "expense" || kind === "income";
    });
    return {
      transactions: this.added.length,
      linked: linked.length,
      withdrawals: this.added.filter((t) => t.link?.kind === "cash").length,
      months: [...new Set(linked.map((t) => t.period.toString()))].sort(),
      rules: this.rules.length,
      accounts: this.emptied.map((a) => `${a.name} ••${a.number}`),
      disconnects: this.everything,
    };
  }

  async apply(ledger: LedgerRepository): Promise<void> {
    for (const record of this.records) ledger.remove(record);
    for (const transaction of this.added) ledger.remove(transaction);
    for (const rule of this.rules) ledger.remove(rule);
    for (const account of this.synced) ledger.remove(account);
    for (const account of this.emptied) ledger.remove(account);
    if (this.everything) {
      const connection = await ledger.syncConnection();
      if (connection) ledger.remove(connection);
    }
  }

  /**
   * Rules for a payee or category that only removed transactions had. With
   * SimpleFIN these are vague words like "Pago", which would mislead later.
   */
  private static learnedOnlyFrom(
    added: BankTransaction[],
    remaining: BankTransaction[],
    rules: LinkRule[],
  ): LinkRule[] {
    const values = (list: BankTransaction[], kind: RuleKind) =>
      new Set(
        list
          .map((t) => LinkRule.normalize(kind === "payee" ? t.payee : t.category))
          .filter((v) => v !== ""),
      );
    return rules.filter((rule) => {
      const removed = values(added, rule.kind);
      return removed.has(rule.value) && !values(remaining, rule.kind).has(rule.value);
    });
  }

  /**
   * Accounts these synced accounts fed whose every transaction is being
   * removed, such as one made with "New account". Accounts another synced
   * account still feeds stay.
   */
  private static async emptied(
    ledger: LedgerRepository,
    synced: SyncedAccount[],
    all: SyncedAccount[],
    added: BankTransaction[],
  ): Promise<Account[]> {
    const stats = await ledger.accountStats();
    const kept = new Set(
      all.filter((a) => !synced.includes(a) && a.account).map((a) => a.account!.id),
    );
    const accounts = new Map<number, Account>();
    for (const a of synced) if (a.account) accounts.set(a.account.id, a.account);
    return [...accounts.values()].filter((account) => {
      if (kept.has(account.id)) return false;
      const removed = added.filter((t) => t.account.id === account.id).length;
      return (stats.get(account.id)?.count ?? 0) === removed;
    });
  }
}
