import { Migration20261201Initial } from "./migration-20261201-initial.js";

/** Applied in order at startup. Add new ones to the end and never edit old ones. */
export const migrations = [{ name: "20261201-initial", class: Migration20261201Initial }];
