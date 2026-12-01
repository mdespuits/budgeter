import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  type ExportFile,
  type ImportPreview,
  type ImportRequest,
  type ImportResult,
  Period,
} from "@budget/core";
import { Injectable } from "@nestjs/common";
import { Month } from "../domain/month.js";
import { MonthRepository } from "../domain/month-repository.js";

/** Facade: taking all the data out, and putting it back. */
@Injectable()
export class TransferService {
  constructor(private readonly months: MonthRepository) {}

  export(): Promise<ExportFile> {
    return this.months.transaction(async (months) => ({
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      months: (await months.all()).map((month) => month.snapshot()),
    }));
  }

  preview(file: ExportFile): Promise<ImportPreview> {
    return this.months.transaction(async (months) => {
      const here = new Set((await months.periods()).map(String));
      const periods = file.months.map((month) => month.period).sort();
      return {
        added: periods.filter((period) => !here.has(period)),
        existing: periods.filter((period) => here.has(period)),
      };
    });
  }

  /** Months not in the file are never touched. All of it is saved, or none of it. */
  import({ file, replace }: ImportRequest): Promise<ImportResult> {
    return this.months.transaction(async (months) => {
      const result: ImportResult = { added: [], replaced: [], kept: [] };
      for (const snapshot of file.months) {
        const existing = await months.find(Period.parse(snapshot.period));
        if (existing && !replace.includes(snapshot.period)) {
          result.kept.push(snapshot.period);
          continue;
        }
        if (existing) {
          months.remove(existing);
          // Deletes the old month before the new one claims its period.
          await months.flush();
        }
        months.add(Month.restore(snapshot));
        (existing ? result.replaced : result.added).push(snapshot.period);
      }
      await months.flush();
      return result;
    });
  }
}
