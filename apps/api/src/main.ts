import "reflect-metadata";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";

const dbPath = resolve(process.env.DB_PATH ?? "../../data/budget.db");
mkdirSync(dirname(dbPath), { recursive: true });

const app = await NestFactory.create<NestExpressApplication>(
  AppModule.create({
    dbPath,
    webDist: process.env.WEB_DIST ? resolve(process.env.WEB_DIST) : undefined,
  }),
);
AppModule.configure(app);
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT ?? 3001), process.env.HOST ?? "127.0.0.1");
