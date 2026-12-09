import type { CashView } from "@budget/core";
import type { Period } from "@budget/core";
import { Injectable } from "@nestjs/common";
import type { Month } from "../../budget/domain/month.js";
import type { BankTransaction } from "../domain/bank-transaction.js";
import type { CashEntry } from "../domain/cash-entry.js";
import type { Wallet } from "../domain/wallet.js";

@Injectable()
export class CashPresenter {
  view(
    period: Period,
    wallet: Wallet,
    withdrawals: readonly BankTransaction[],
    entries: readonly CashEntry[],
    month: Month | null,
  ): CashView {
    const inMonth = <T extends { period: Period }>(list: readonly T[]) =>
      list.filter((item) => item.period.equals(period));
    return {
      period: period.toString(),
      onHand: wallet.onHand(),
      withdrawn: wallet.withdrawnIn(period),
      spent: wallet.spentIn(period),
      added: wallet.addedIn(period),
      withdrawals: inMonth(withdrawals).map((w) => ({
        id: w.id,
        date: w.date,
        payee: w.payee || w.description,
        account: `${w.account.name} ••${w.account.number}`,
        charged: w.amount,
        received: w.cash!.minor,
        currency: w.cash!.currency,
      })),
      entries: inMonth(entries).map((e) => ({
        id: e.id,
        kind: e.kind,
        date: e.date,
        description: e.description,
        amount: e.amount.minor,
        currency: e.amount.currency,
        expense: e.expense && { id: e.expense.id, name: e.expense.name },
      })),
      expenses:
        month &&
        month.children().flatMap((category) =>
          category.children().map((expense) => ({
            id: expense.id,
            name: expense.name,
            category: category.name,
            currency: expense.currency,
          })),
        ),
    };
  }
}
