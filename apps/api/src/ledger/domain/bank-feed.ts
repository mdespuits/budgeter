import { DomainError } from "@budget/core";

/** One transaction as the bank feed gives it, already in this app's terms. */
export interface FeedTransaction {
  externalId: string;
  date: string;
  /** Cents, money out positive, as stored here. */
  amount: number;
  description: string;
  payee: string;
  category: string;
}

export interface FeedAccount {
  connId: string;
  externalId: string;
  name: string;
  institution: string;
  currency: string;
  /** Posted dollar transactions. Empty for other currencies. */
  transactions: FeedTransaction[];
  /** Left out: pending, not in dollars, or unreadable. */
  skipped: number;
}

export interface FeedProblem {
  code: string;
  message: string;
  connId: string | null;
  accountId: string | null;
}

export interface FeedResult {
  accounts: FeedAccount[];
  problems: FeedProblem[];
}

/** Bank text is shown in the app: control characters become spaces, and it is cut to length. */
export function plainText(value: string, max: number): string {
  const spaced = [...value].map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c));
  return spaced.join("").replace(/\s+/g, " ").trim().slice(0, max);
}

/** The feed refused: payment is due, or the key no longer works. */
export class FeedRefusedError extends DomainError {
  constructor(
    readonly reason: "unpaid" | "revoked",
    message: string,
  ) {
    super(message);
  }
}

/** The feed could not be reached or answered with something unreadable. */
export class FeedUnavailableError extends DomainError {}

/**
 * Adapter: where bank transactions come from without a file. Also the
 * injection token, so tests use a fake.
 */
export abstract class BankFeed {
  /** Exchanges a one-time setup code for the long-lived access key. */
  abstract claim(setupCode: string): Promise<string>;

  /**
   * Accounts and their posted transactions from `since` (a day) onwards. With
   * `since` null, only the accounts.
   */
  abstract fetch(access: string, since: string | null): Promise<FeedResult>;
}
