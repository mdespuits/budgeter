import type { AccountView, LineChoices, TransactionView, TransactionsView } from "@budget/core";
import { Injectable } from "@nestjs/common";
import type { Month } from "../../budget/domain/month.js";
import type { Account } from "../domain/account.js";
import type { BankTransaction } from "../domain/bank-transaction.js";
import type { Suggester } from "../domain/suggester.js";

@Injectable()
export class LedgerPresenter {
  account(account: Account, stats?: { count: number; last: string }): AccountView {
    return {
      id: account.id,
      institution: account.institution,
      number: account.number,
      name: account.name,
      type: account.type,
      transactions: stats?.count ?? 0,
      lastDate: stats?.last ?? null,
    };
  }

  month(
    period: string,
    month: Month | null,
    transactions: BankTransaction[],
    suggester: Suggester,
  ): TransactionsView {
    return {
      period,
      choices: month && this.choices(month),
      transactions: transactions.map((t) => this.transaction(t, month, suggester)),
    };
  }

  private transaction(
    transaction: BankTransaction,
    month: Month | null,
    suggester: Suggester,
  ): TransactionView {
    const { account } = transaction;
    const link = transaction.link;
    return {
      id: transaction.id,
      date: transaction.date,
      payee: transaction.payee,
      description: transaction.description,
      amount: transaction.amount,
      category: transaction.category,
      account: {
        id: account.id,
        name: account.name,
        number: account.number,
        institution: account.institution,
      },
      link,
      cash: transaction.cash && {
        received: transaction.cash.minor,
        currency: transaction.cash.currency,
      },
      suggestion: link ? null : suggester.suggest(transaction, month),
    };
  }

  private choices(month: Month): LineChoices {
    return {
      expenses: month.children().flatMap((category) =>
        category.children().map((expense) => ({
          id: expense.id,
          name: expense.name,
          category: category.name,
          currency: expense.currency,
        })),
      ),
      incomes: month.incomes().map((income) => ({ id: income.id, name: income.name })),
    };
  }
}
