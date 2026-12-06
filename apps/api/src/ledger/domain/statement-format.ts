import { InvalidValueError, Money, Period } from "@budget/core";
import type { TransactionFacts } from "./bank-transaction.js";

/** One transaction as a statement file gives it, with its account. */
export interface StatementRow extends TransactionFacts {
  institution: string;
  /** Last digits, or the account's name when the bank gives none. */
  number: string;
  accountName: string;
  accountType: string;
}

/** Adapter: turns one bank or app's file into statement rows. One subclass per format. */
export abstract class StatementFormat {
  abstract read(text: string): StatementRow[];

  /** "12", "12.5", "-1,234.56" → cents, without floating point. */
  protected cents(text: string, line: number): number {
    const match = /^(-)?\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
    if (!match) throw new InvalidValueError(`Line ${line}: "${text}" is not an amount.`);
    const whole = Number(match[2]!.replaceAll(",", ""));
    const cents = whole * 100 + Number((match[3] ?? "").padEnd(2, "0"));
    if (cents > Money.MAX_INPUT_MINOR) {
      throw new InvalidValueError(`Line ${line}: the amount is too large.`);
    }
    return match[1] ? -cents : cents;
  }

  protected date(text: string, line: number): string {
    const date = text.trim();
    const valid =
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Period.PATTERN.test(date.slice(0, 7)) &&
      !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) &&
      new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);
    if (!valid)
      throw new InvalidValueError(`Line ${line}: "${text}" is not a date like 2026-12-31.`);
    return date;
  }
}

/** Reads comma-separated text: quoted fields, doubled quotes, CRLF and a BOM. */
export class CsvReader {
  static rows(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = "";
    let quoted = false;
    const source = text.startsWith("﻿") ? text.slice(1) : text;
    for (let i = 0; i < source.length; i++) {
      const char = source[i];
      if (quoted) {
        if (char === '"' && source[i + 1] === '"') {
          field += '"';
          i++;
        } else if (char === '"') {
          quoted = false;
        } else {
          field += char;
        }
      } else if (char === '"' && field === "") {
        quoted = true;
      } else if (char === ",") {
        row.push(field);
        field = "";
      } else if (char === "\n" || char === "\r") {
        if (char === "\r" && source[i + 1] === "\n") i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += char;
      }
    }
    if (quoted) throw new InvalidValueError("The file ends inside a quoted value.");
    if (field !== "" || row.length > 0) rows.push([...row, field]);
    return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
  }
}
