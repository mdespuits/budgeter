import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  type ExportFile,
  type ImportPreview,
  type ImportRequest,
  type ImportResult,
  type LinkSnapshot,
  Period,
  type TransactionSnapshot,
} from "@budget/core";
import { Injectable } from "@nestjs/common";
import { Account } from "../../ledger/domain/account.js";
import { BankTransaction } from "../../ledger/domain/bank-transaction.js";
import { LedgerRepository } from "../../ledger/domain/ledger-repository.js";
import { LinkRule } from "../../ledger/domain/link-rule.js";
import { Month } from "../domain/month.js";

/** Facade: taking all the data out, and putting it back. */
@Injectable()
export class TransferService {
  constructor(private readonly ledger: LedgerRepository) {}

  export(): Promise<ExportFile> {
    return this.ledger.transaction(async (ledger) => ({
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      months: (await ledger.months.all()).map((month) => month.snapshot()),
      accounts: (await ledger.accounts()).map((account) => ({
        institution: account.institution,
        number: account.number,
        name: account.name,
        type: account.type,
      })),
      transactions: (await ledger.all()).map((transaction) => this.snapshot(transaction)),
      rules: (await ledger.rules()).map((rule) => ({
        kind: rule.kind,
        value: rule.value,
        line: rule.line,
        key: rule.key,
      })),
    }));
  }

  preview(file: ExportFile): Promise<ImportPreview> {
    return this.ledger.transaction(async (ledger) => {
      const here = new Set((await ledger.months.periods()).map(String));
      const periods = file.months.map((month) => month.period).sort();
      const stored = await this.storedKeys(ledger);
      return {
        added: periods.filter((period) => !here.has(period)),
        existing: periods.filter((period) => here.has(period)),
        newTransactions: file.transactions.filter((t) => !stored.has(this.keyOf(t))).length,
      };
    });
  }

  /**
   * Months not in the file are never touched. Transactions already stored are
   * kept, and take the file's link only if they have none. All of it is saved,
   * or none of it.
   */
  import({ file, replace }: ImportRequest): Promise<ImportResult> {
    return this.ledger.transaction(async (ledger) => {
      const result: ImportResult = { added: [], replaced: [], kept: [], transactions: 0 };
      const months = ledger.months;
      // Asked once: a query per month is slow against a remote database.
      const here = new Set((await months.periods()).map(String));
      const restored: Month[] = [];
      for (const snapshot of file.months) {
        const existing = here.has(snapshot.period);
        if (existing && !replace.includes(snapshot.period)) {
          result.kept.push(snapshot.period);
          continue;
        }
        if (existing) {
          const old = await months.find(Period.parse(snapshot.period));
          if (old) {
            old.release();
            months.remove(old);
          }
        }
        restored.push(Month.restore(snapshot));
        (existing ? result.replaced : result.added).push(snapshot.period);
      }
      // Deletes the old months before the new ones claim their periods.
      await months.flush();
      for (const month of restored) months.add(month);
      await months.flush();

      result.transactions = await this.restoreLedger(ledger, file);
      await ledger.flush();
      return result;
    });
  }

  private async restoreLedger(ledger: LedgerRepository, file: ExportFile): Promise<number> {
    const accounts = new Map(
      (await ledger.accounts()).map((a) => [Account.identity(a.institution, a.number), a]),
    );
    for (const { institution, number, name, type } of file.accounts) {
      const identity = Account.identity(institution, number);
      if (accounts.has(identity)) continue;
      const account = new Account(institution, number, name, type);
      accounts.set(identity, account);
      ledger.add(account);
    }

    const rules = await ledger.rules();
    for (const { kind, value, line, key } of file.rules) {
      if (rules.some((rule) => rule.kind === kind && rule.value === LinkRule.normalize(value))) {
        continue;
      }
      ledger.add(new LinkRule(kind, value, line, key));
    }

    const stored = new Map(
      (await ledger.all()).map((t) => [`${t.fingerprint}:${t.occurrence}`, t]),
    );
    const months = new Map((await ledger.months.all()).map((m) => [m.period.toString(), m]));
    let added = 0;
    for (const snapshot of file.transactions) {
      let transaction = stored.get(this.keyOf(snapshot));
      if (!transaction) {
        const identity = Account.identity(snapshot.institution, snapshot.number);
        let account = accounts.get(identity);
        if (!account) {
          account = new Account(snapshot.institution, snapshot.number, snapshot.number, "");
          accounts.set(identity, account);
          ledger.add(account);
        }
        transaction = new BankTransaction(account, snapshot, snapshot.occurrence);
        ledger.add(transaction);
        added++;
      }
      if (transaction.isUnassigned() && snapshot.link) {
        this.relink(transaction, snapshot.link, months.get(snapshot.date.slice(0, 7)));
      }
    }
    return added;
  }

  /** Links by key, in the transaction's own month. A line that is gone stays unlinked. */
  private relink(transaction: BankTransaction, link: LinkSnapshot, month: Month | undefined): void {
    if (link.kind === "excluded") return transaction.exclude();
    const line =
      link.kind === "expense" ? month?.expenseByKey(link.key) : month?.incomeByKey(link.key);
    if (!line) return;
    if (link.kind === "expense") transaction.linkToExpense(month!.expenseByKey(link.key)!);
    else transaction.linkToIncome(month!.incomeByKey(link.key)!);
  }

  private snapshot(transaction: BankTransaction): TransactionSnapshot {
    const { expense, income } = transaction;
    const link: LinkSnapshot | null = expense
      ? { kind: "expense", key: expense.key }
      : income
        ? { kind: "income", key: income.key }
        : transaction.link
          ? { kind: "excluded" }
          : null;
    return {
      institution: transaction.account.institution,
      number: transaction.account.number,
      date: transaction.date,
      payee: transaction.payee,
      description: transaction.description,
      amount: transaction.amount,
      category: transaction.category,
      occurrence: transaction.occurrence,
      link,
    };
  }

  private async storedKeys(ledger: LedgerRepository): Promise<Set<string>> {
    return new Set((await ledger.stored()).map((k) => `${k.fingerprint}:${k.occurrence}`));
  }

  private keyOf(snapshot: TransactionSnapshot): string {
    return `${BankTransaction.fingerprintOf(snapshot, snapshot)}:${snapshot.occurrence}`;
  }
}
