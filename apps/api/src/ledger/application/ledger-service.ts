import {
  type AccountView,
  type LinkInput,
  Money,
  Period,
  type StatementSummary,
  type StatementUpload,
  type TransactionsView,
} from "@budget/core";
import { Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError } from "../../budget/domain/errors.js";
import type { Month } from "../../budget/domain/month.js";
import type { BankTransaction } from "../domain/bank-transaction.js";
import { LedgerRepository } from "../domain/ledger-repository.js";
import { LinkRule, type RuleLine } from "../domain/link-rule.js";
import { RocketMoneyCsv } from "../domain/rocket-money-csv.js";
import type { StatementFormat } from "../domain/statement-format.js";
import { Suggester } from "../domain/suggester.js";
import { LedgerPresenter } from "./ledger-presenter.js";
import { StatementPreview, StatementSave } from "./statement-import.js";

const FORMATS: Record<StatementUpload["format"], StatementFormat> = {
  "rocket-money": new RocketMoneyCsv(),
};

/** Facade: bank accounts, their transactions, and where each one counts. */
@Injectable()
export class LedgerService {
  constructor(
    private readonly ledger: LedgerRepository,
    private readonly presenter: LedgerPresenter,
  ) {}

  accounts(): Promise<AccountView[]> {
    return this.ledger.transaction(async (ledger) => {
      const stats = await ledger.accountStats();
      return (await ledger.accounts()).map((a) => this.presenter.account(a, stats.get(a.id)));
    });
  }

  /** Reads the whole file first, so a bad line changes nothing. */
  previewStatement(upload: StatementUpload): Promise<StatementSummary> {
    const rows = FORMATS[upload.format].read(upload.text);
    return this.ledger.transaction((ledger) => new StatementPreview(ledger).run(rows));
  }

  importStatement(upload: StatementUpload): Promise<StatementSummary> {
    const rows = FORMATS[upload.format].read(upload.text);
    return this.ledger.transaction((ledger) => new StatementSave(ledger).run(rows));
  }

  transactions(period: string): Promise<TransactionsView> {
    return this.ledger.transaction((ledger) => this.view(ledger, Period.parse(period)));
  }

  /** Links a transaction, or with null unlinks it, and learns for next time. */
  link(id: number, input: LinkInput | null): Promise<TransactionsView> {
    return this.ledger.transaction(async (ledger) => {
      const transaction = await this.load(ledger, id);
      const month = await ledger.months.find(transaction.period);
      if (input === null) {
        transaction.unlink();
      } else {
        this.apply(transaction, input, month);
        await this.learn(ledger, transaction, input, month);
      }
      await ledger.flush();
      return this.view(ledger, transaction.period, month);
    });
  }

  /** Takes every suggestion for the month's unlinked transactions. */
  acceptSuggestions(period: string): Promise<TransactionsView> {
    return this.ledger.transaction(async (ledger) => {
      const at = Period.parse(period);
      const month = await ledger.months.find(at);
      const suggester = Suggester.from(await ledger.rules());
      for (const transaction of await ledger.inMonth(at)) {
        if (!transaction.isUnassigned()) continue;
        const suggestion = suggester.suggest(transaction, month);
        if (suggestion) this.apply(transaction, suggestion, month);
      }
      await ledger.flush();
      return this.view(ledger, at, month);
    });
  }

  remove(id: number): Promise<TransactionsView> {
    return this.ledger.transaction(async (ledger) => {
      const transaction = await this.load(ledger, id);
      const month = await ledger.months.find(transaction.period);
      transaction.unlink();
      ledger.remove(transaction);
      await ledger.flush();
      return this.view(ledger, transaction.period, month);
    });
  }

  private apply(transaction: BankTransaction, input: LinkInput, month: Month | null): void {
    if (input.kind === "excluded") return transaction.exclude();
    if (input.kind === "cash") {
      // Already a withdrawal: keep the cash the person said they received.
      if (transaction.cash) return;
      return transaction.markAsCash(this.estimate(transaction, month));
    }
    if (!month) {
      throw new ConflictError(`${transaction.period.label()} has no budget yet.`);
    }
    if (input.kind === "expense") transaction.linkToExpense(month.expense(input.id));
    else transaction.linkToIncome(month.income(input.id));
  }

  /**
   * A first guess at the cash received: pesos at the month's rate, or dollars
   * when the month has no budget. The bank's amount includes its fees, so the
   * person corrects it on the Cash page.
   */
  private estimate(transaction: BankTransaction, month: Month | null): Money {
    const charged = Money.of(Math.abs(transaction.amount), "USD");
    return month ? month.converters.convert(charged, "MXN") : charged;
  }

  /** The newest choice for this payee and category wins. */
  private async learn(
    ledger: LedgerRepository,
    transaction: BankTransaction,
    input: LinkInput,
    month: Month | null,
  ): Promise<void> {
    const line: RuleLine = input.kind;
    const key =
      input.kind === "expense"
        ? month!.expense(input.id).key
        : input.kind === "income"
          ? month!.income(input.id).key
          : "";
    const rules = await ledger.rules();
    const values = [
      ["payee", transaction.payee],
      ["category", transaction.category === "Uncategorized" ? "" : transaction.category],
    ] as const;
    for (const [kind, value] of values) {
      if (!LinkRule.normalize(value)) continue;
      const rule = rules.find((r) => r.kind === kind && r.value === LinkRule.normalize(value));
      if (rule) rule.pointTo(line, key);
      else ledger.add(new LinkRule(kind, value, line, key));
    }
  }

  private async view(
    ledger: LedgerRepository,
    period: Period,
    known?: Month | null,
  ): Promise<TransactionsView> {
    const month = known === undefined ? await ledger.months.find(period) : known;
    return this.presenter.month(
      period.toString(),
      month,
      await ledger.inMonth(period),
      Suggester.from(await ledger.rules()),
    );
  }

  private async load(ledger: LedgerRepository, id: number): Promise<BankTransaction> {
    const transaction = await ledger.find(id);
    if (!transaction) throw new NotFoundError("That transaction is not here any more.");
    return transaction;
  }
}
