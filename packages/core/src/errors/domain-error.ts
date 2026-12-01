/** A rule of the budget was broken. The message is safe to show to the user. */
export abstract class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** A value that can never be valid, such as a negative rate. */
export class InvalidValueError extends DomainError {}

/** Arithmetic between two currencies without an explicit conversion. */
export class CurrencyMismatchError extends DomainError {}
