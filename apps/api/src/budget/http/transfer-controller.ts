import {
  type ExportFile,
  exportFileSchema,
  type ImportPreview,
  type ImportRequest,
  type ImportResult,
  importRequestSchema,
} from "@budget/core";
import { Body, Controller, Get, Header, HttpCode, Post } from "@nestjs/common";
import { TransferService } from "../application/transfer-service.js";
import { FilePipe } from "./zod-pipe.js";

@Controller()
export class TransferController {
  constructor(private readonly transfer: TransferService) {}

  @Get("export")
  @Header("Cache-Control", "no-store")
  export(): Promise<ExportFile> {
    return this.transfer.export();
  }

  @Post("import/preview")
  @HttpCode(200)
  preview(@Body(new FilePipe(exportFileSchema)) file: ExportFile): Promise<ImportPreview> {
    return this.transfer.preview(file);
  }

  @Post("import")
  @HttpCode(200)
  import(@Body(new FilePipe(importRequestSchema)) body: ImportRequest): Promise<ImportResult> {
    return this.transfer.import(body);
  }
}
