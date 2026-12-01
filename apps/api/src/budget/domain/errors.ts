import { DomainError } from "@budget/core";

export class NotFoundError extends DomainError {}

/** The request is valid but the budget's current state does not allow it. */
export class ConflictError extends DomainError {}
