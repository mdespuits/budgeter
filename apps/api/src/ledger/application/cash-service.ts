import {
  type CashReceived,
  type CashView,
  type CreateCashEntry,
  Money,
  Period,
  type UpdateCashEntry,
} from "@budget/core";
import { Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError } from "../../budget/domain/errors.js";
import type { Month } from "../../budget/domain/month.js";
import { CashEntry } from "../domain/cash-entry.js";
import { LedgerRepository } from "../domain/ledger-repository.js";
import { Wallet } from "../domain/wallet.js";
import { CashPresenter } from "./cash-presenter.js";

/** Facade: cash on hand, the withdrawals that fill it, and what it was spent on. */
@Injectable()
export class CashService {
  constructor(
    private readonly ledger: LedgerRepository,
    private readonly presenter: CashPresenter,
  ) {}

  view(period: string): Promise<CashView> {
    return this.ledger.transaction((ledger) => this.show(ledger, Period.parse(period)));
  }

  add(input: CreateCashEntry): Promise<CashView> {
    return this.ledger.transaction(async (ledger) => {
      const entry = new CashEntry(input.kind, {
        date: input.date,
        description: input.description,
        amount: Money.of(input.amount, input.currency),
      });
      if (input.expenseId !== null)
        entry.countIn(await this.expense(ledger, entry, input.expenseId));
      ledger.add(entry);
      await ledger.flush();
      return this.show(ledger, entry.period);
    });
  }

  /** Answers with the month the entry is in now, which a new date may have changed. */
  update(id: number, input: UpdateCashEntry): Promise<CashView> {
    return this.ledger.transaction(async (ledger) => {
      const entry = await this.load(ledger, id);
      if (input.description !== undefined) entry.describe(input.description);
      if (input.amount !== undefined || input.currency !== undefined) {
        entry.record(
          Money.of(input.amount ?? entry.amount.minor, input.currency ?? entry.amount.currency),
        );
      }
      if (input.date !== undefined) {
        const key = entry.expense?.key;
        entry.redate(input.date);
        // Kept in the same line of the new month, when it has one.
        if (key && !entry.expense && input.expenseId === undefined) {
          const line = (await ledger.months.find(entry.period))?.expenseByKey(key);
          if (line) entry.countIn(line);
        }
      }
      if (input.expenseId === null) entry.unlink();
      else if (input.expenseId !== undefined) {
        entry.countIn(await this.expense(ledger, entry, input.expenseId));
      }
      await ledger.flush();
      return this.show(ledger, entry.period);
    });
  }

  remove(id: number): Promise<CashView> {
    return this.ledger.transaction(async (ledger) => {
      const entry = await this.load(ledger, id);
      entry.unlink();
      ledger.remove(entry);
      await ledger.flush();
      return this.show(ledger, entry.period);
    });
  }

  /** Corrects how much cash a withdrawal gave. */
  receive(transactionId: number, input: CashReceived): Promise<CashView> {
    return this.ledger.transaction(async (ledger) => {
      const transaction = await ledger.find(transactionId);
      if (!transaction) throw new NotFoundError("That transaction is not here any more.");
      if (!transaction.cash) {
        throw new ConflictError("Mark the transaction as a cash withdrawal first.");
      }
      transaction.receive(Money.of(input.received, input.currency));
      await ledger.flush();
      return this.show(ledger, transaction.period);
    });
  }

  private async expense(ledger: LedgerRepository, entry: CashEntry, id: number) {
    const month = await ledger.months.find(entry.period);
    if (!month) throw new ConflictError(`${entry.period.label()} has no budget yet.`);
    return month.expense(id);
  }

  private async show(ledger: LedgerRepository, period: Period): Promise<CashView> {
    const withdrawals = await ledger.withdrawals();
    const entries = await ledger.cashEntries();
    const month: Month | null = await ledger.months.find(period);
    return this.presenter.view(
      period,
      new Wallet(withdrawals, entries),
      withdrawals,
      entries,
      month,
    );
  }

  private async load(ledger: LedgerRepository, id: number): Promise<CashEntry> {
    const entry = await ledger.findCash(id);
    if (!entry) throw new NotFoundError("That cash entry is not here any more.");
    // Loads its month, so the line's list of cash is there to change.
    if (entry.expense) await ledger.months.find(entry.period);
    return entry;
  }
}
