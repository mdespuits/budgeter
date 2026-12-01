import { DomainError } from "@budget/core";
import { type ArgumentsHost, Catch, type ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import { TooManyAttemptsError } from "../../access/attempt-limit.js";
import { ConflictError, NotFoundError } from "../domain/errors.js";

@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter<DomainError> {
  catch(error: DomainError, host: ArgumentsHost): void {
    const statusCode = this.status(error);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(statusCode)
      .json({ statusCode, message: error.message });
  }

  private status(error: DomainError): number {
    if (error instanceof NotFoundError) return 404;
    if (error instanceof ConflictError) return 409;
    if (error instanceof TooManyAttemptsError) return 429;
    return 400;
  }
}
