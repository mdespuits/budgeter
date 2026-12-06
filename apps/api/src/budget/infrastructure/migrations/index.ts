import { Migration20261201Initial } from "./migration-20261201-initial.js";
import { Migration20261204Transactions } from "./migration-20261204-transactions.js";

/** Applied in order at startup. Add new ones to the end and never edit old ones. */
export const migrations = [
  { name: "20261201-initial", class: Migration20261201Initial },
  { name: "20261204-transactions", class: Migration20261204Transactions },
];
