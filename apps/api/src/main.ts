import "reflect-metadata";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { Settings } from "./settings.js";

const settings = await Settings.fromEnv(process.env);
if ("path" in settings.database) mkdirSync(dirname(settings.database.path), { recursive: true });

const app = await NestFactory.create<NestExpressApplication>(AppModule.create(settings));
AppModule.configure(app);
app.enableShutdownHooks();
await app.listen(settings.port, settings.host);
