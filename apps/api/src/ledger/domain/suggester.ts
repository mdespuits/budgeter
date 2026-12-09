import type { LinkInput } from "@budget/core";
import type { Month } from "../../budget/domain/month.js";
import type { BankTransaction } from "./bank-transaction.js";
import { LinkRule, type RuleKind } from "./link-rule.js";

/**
 * Chain of Responsibility: each suggester tries its own rules, and passes the
 * transaction on when it has nothing that fits this month.
 */
export abstract class Suggester {
  constructor(private readonly next: Suggester | null = null) {}

  suggest(transaction: BankTransaction, month: Month | null): LinkInput | null {
    return this.own(transaction, month) ?? this.next?.suggest(transaction, month) ?? null;
  }

  protected abstract own(transaction: BankTransaction, month: Month | null): LinkInput | null;

  /** The chain used everywhere: payee first, then the statement's category. */
  static from(rules: readonly LinkRule[]): Suggester {
    return new RuleSuggester("payee", rules, new RuleSuggester("category", rules));
  }
}

/** Uses what was learned from earlier links, matching one field. */
export class RuleSuggester extends Suggester {
  private readonly byValue: Map<string, LinkRule>;

  constructor(
    private readonly kind: RuleKind,
    rules: readonly LinkRule[],
    next: Suggester | null = null,
  ) {
    super(next);
    this.byValue = new Map(rules.filter((r) => r.kind === kind).map((r) => [r.value, r]));
  }

  protected own(transaction: BankTransaction, month: Month | null): LinkInput | null {
    const rule = this.byValue.get(LinkRule.normalize(transaction[this.kind]));
    if (!rule) return null;
    if (rule.line === "excluded") return { kind: "excluded" };
    if (rule.line === "cash") return transaction.amount > 0 ? { kind: "cash" } : null;
    // The line must exist in this transaction's own month.
    const line =
      rule.line === "expense" ? month?.expenseByKey(rule.key) : month?.incomeByKey(rule.key);
    return line ? { kind: rule.line, id: line.id } : null;
  }
}
