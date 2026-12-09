import { Migration20261201Initial } from "./migration-20261201-initial.js";
import { Migration20261204Transactions } from "./migration-20261204-transactions.js";
import { Migration20261209Cash } from "./migration-20261209-cash.js";
import { Migration20261210Sync } from "./migration-20261210-sync.js";

/** Applied in order at startup. Add new ones to the end and never edit old ones. */
export const migrations = [
  { name: "20261201-initial", class: Migration20261201Initial },
  { name: "20261204-transactions", class: Migration20261204Transactions },
  { name: "20261209-cash", class: Migration20261209Cash },
  { name: "20261210-sync", class: Migration20261210Sync },
];
