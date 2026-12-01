import { BadRequestException, type PipeTransform } from "@nestjs/common";
import { z } from "zod";

export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const [issue] = result.error.issues;
    throw new BadRequestException(issue ? this.describe(issue) : "Invalid input.");
  }

  protected describe(issue: z.core.$ZodIssue): string {
    return issue.message;
  }
}

/** For files, where the message alone would not say which value is wrong. */
export class FilePipe<T> extends ZodPipe<T> {
  protected override describe(issue: z.core.$ZodIssue): string {
    const where = issue.path.filter((part) => part !== "file");
    return where.length > 1
      ? `${issue.message} (at ${where.map(String).join(".")})`
      : issue.message;
  }
}

export const idPipe = new ZodPipe(
  z
    .string()
    .regex(/^[1-9]\d{0,14}$/, "Invalid id.")
    .transform(Number) as unknown as z.ZodType<number>,
);
