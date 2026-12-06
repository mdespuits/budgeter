import { InvalidValueError } from "@budget/core";
import { CsvReader, StatementFormat, type StatementRow } from "./statement-format.js";

const COLUMNS = [
  "Date",
  "Account Type",
  "Account Name",
  "Account Number",
  "Institution Name",
  "Name",
  "Amount",
  "Description",
  "Category",
] as const;

/**
 * Rocket Money's "Export transactions" CSV: every linked account in one file.
 * Positive amounts are money out, as stored here.
 */
export class RocketMoneyCsv extends StatementFormat {
  read(text: string): StatementRow[] {
    const [header, ...records] = CsvReader.rows(text);
    const index = new Map(header?.map((name, i) => [name.trim(), i]));
    const missing = COLUMNS.filter((column) => !index.has(column));
    if (!header || missing.length > 0) {
      throw new InvalidValueError(
        `This is not a Rocket Money export. Missing: ${missing.join(", ") || "everything"}.`,
      );
    }
    return records.map((cells, i) => {
      const line = i + 2;
      const cell = (column: (typeof COLUMNS)[number] | "Custom Name") =>
        (index.has(column) ? (cells[index.get(column)!] ?? "") : "").trim();
      const institution = cell("Institution Name") || "Unknown bank";
      const accountName = cell("Account Name") || "Account";
      return {
        institution,
        number: cell("Account Number") || accountName,
        accountName,
        accountType: cell("Account Type"),
        date: this.date(cell("Date"), line),
        payee: cell("Custom Name") || cell("Name"),
        description: cell("Description"),
        amount: this.cents(cell("Amount"), line),
        category: cell("Category"),
      };
    });
  }
}
