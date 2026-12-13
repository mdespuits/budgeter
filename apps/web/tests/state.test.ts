import type { CashView, ExpenseView, ExportFile, MonthView, TransactionsView } from "@budget/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError } from "@/api/api-client";
import { BudgetStore } from "@/state/budget-store";
import { CashStore } from "@/state/cash-store";
import * as edits from "@/state/commands/edit-commands";
import { TransactionsStore } from "@/state/transactions-store";
import { RemoveLineCommand } from "@/state/commands/structure-commands";
import { SessionStore } from "@/state/session-store";
import { StoreRegistry } from "@/state/store-registry";
import { TransferStore } from "@/state/transfer-store";

const P = "2026-12";
const both = { USD: 0, MXN: 0 };
const totals = { assigned: both, actual: both, available: both };

function sample(): MonthView {
  return {
    period: P,
    rate: 200_000,
    incomes: [{ id: 1, name: "Pay", expected: 100, received: 0, linked: 0, position: 0 }],
    categories: [
      {
        id: 2,
        key: "c",
        name: "Home",
        position: 0,
        totals,
        expenses: [
          {
            id: 3,
            key: "e",
            name: "Rent",
            currency: "USD",
            assigned: 10,
            actual: 5,
            available: 5,
            linked: 0,
            cash: 0,
            position: 0,
            totals,
          },
        ],
      },
    ],
    totals: { ...totals, income: both, received: both, leftToAssign: both },
  };
}

/** A server holding one month, whose next answers can be delayed or refused. */
class FakeApi extends ApiClient {
  month_ = sample();
  log: unknown[] = [];
  failNext = false;
  gate: Promise<void> = Promise.resolve();

  override month = async () => this.month_;
  override update: ApiClient["update"] = async (_period, kind, id, body) => {
    await this.gate;
    this.log.push([kind, id, body]);
    if (this.failNext) {
      this.failNext = false;
      throw new ApiError(400, "Refused");
    }
    const patch = <T extends { id: number }>(line: T): T =>
      line.id === id ? { ...line, ...body } : line;
    this.month_ = {
      ...this.month_,
      incomes: this.month_.incomes.map(patch),
      categories: this.month_.categories.map((c) => ({
        ...patch(c),
        expenses: c.expenses.map(patch),
      })),
    };
    return this.month_;
  };
  override changeRate = async (_p: string, rate: number) => {
    this.month_ = { ...this.month_, rate };
    return this.month_;
  };
  override remove: ApiClient["remove"] = async () => this.month_;
}

async function setup() {
  const api = new FakeApi();
  const store = new BudgetStore(P, api);
  await store.load();
  return { api, store, rent: () => rentOf(store.snapshot().month!) };
}
const rentOf = (month: MonthView): ExpenseView => month.categories[0]!.expenses[0]!;

describe("commands", () => {
  const month = sample();
  const category = month.categories[0]!;
  const rent = category.expenses[0]!;
  const income = month.incomes[0]!;
  it.each([
    ["assign", new edits.AssignAmountCommand(P, rent, 99)],
    ["actual", new edits.RecordActualCommand(P, rent, 99)],
    ["currency", new edits.ChangeCurrencyCommand(P, rent, "MXN")],
    ["expect", new edits.ExpectIncomeCommand(P, income, 99)],
    ["rename income", new edits.RenameCommand(P, "incomes", income, "New")],
    ["rename category", new edits.RenameCommand(P, "categories", category, "New")],
    ["rename expense", new edits.RenameCommand(P, "expenses", rent, "New")],
    ["move", new edits.MoveCommand(P, "expenses", rent, 4)],
    ["rate", new edits.ChangeRateCommand(P, 200_000, 180_000)],
    [
      "edit several fields",
      new edits.EditLineCommand(P, "expenses", rent, {
        name: "Lodging",
        currency: "MXN",
        assigned: 7,
      }),
    ],
  ])("%s executes and undoes", async (kind, command) => {
    const api = new FakeApi();
    const changed = await command.execute(api);
    expect(changed).not.toEqual(month);
    if (kind !== "move") expect(command.preview(month)).toEqual(changed);
    expect(await command.undo(api)).toEqual(month);
    expect(command.previewUndo(command.preview(month))).toEqual(month);
  });
});

describe("EditLineCommand", () => {
  it("sends every field in one request, and takes them all back in one undo", async () => {
    const { api, store, rent } = await setup();
    await store.run(
      new edits.EditLineCommand(P, "expenses", rent(), { name: "Lodging", actual: 7 }),
    );
    expect(rent()).toMatchObject({ name: "Lodging", actual: 7 });
    await store.undo();
    expect(rent()).toMatchObject({ name: "Rent", actual: 5 });
    expect(api.log).toEqual([
      ["expenses", 3, { name: "Lodging", actual: 7 }],
      ["expenses", 3, { name: "Rent", actual: 5 }],
    ]);
  });
});

describe("BudgetStore", () => {
  it("shows an edit at once and notifies observers until they leave", async () => {
    const { store, rent } = await setup();
    const listener = vi.fn();
    const leave = store.subscribe(listener);
    const saved = store.run(new edits.AssignAmountCommand(P, rent(), 50));
    expect(rent().assigned).toBe(50);
    expect(store.snapshot().saving).toBe(true);
    expect(await saved).toBe(true);
    expect(store.snapshot().saving).toBe(false);
    expect(listener).toHaveBeenCalled();
    leave();
    listener.mockClear();
    await store.run(new edits.AssignAmountCommand(P, rent(), 51));
    expect(listener).not.toHaveBeenCalled();
  });

  it("rolls back a refused edit and says why, keeping later ones", async () => {
    const { api, store, rent } = await setup();
    api.failNext = true;
    const first = store.run(new edits.AssignAmountCommand(P, rent(), 50));
    const second = store.run(new edits.RecordActualCommand(P, rent(), 7));
    expect(await first).toBe(false);
    expect(store.snapshot().error).toBe("Refused");
    expect([rent().assigned, rent().actual]).toEqual([10, 7]);
    expect(await second).toBe(true);
    expect([rent().assigned, rent().actual]).toEqual([10, 7]);
  });

  it("sends edits one at a time, in order", async () => {
    const { api, store, rent } = await setup();
    let open = () => {};
    api.gate = new Promise((resolve) => (open = resolve));
    const runs = [1, 2, 3].map((n) => store.run(new edits.AssignAmountCommand(P, rent(), n)));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(api.log).toEqual([]);
    expect(rent().assigned).toBe(3);
    open();
    await Promise.all(runs);
    expect(api.log).toEqual([1, 2, 3].map((n) => ["expenses", 3, { assigned: n }]));
    expect(rent().assigned).toBe(3);
  });

  it("undoes the latest edit, newest first", async () => {
    const { store, rent } = await setup();
    await store.run(new edits.AssignAmountCommand(P, rent(), 50));
    await store.run(new edits.AssignAmountCommand(P, rent(), 60));
    await store.undo();
    expect(rent().assigned).toBe(50);
    await store.undo();
    expect(rent().assigned).toBe(10);
    expect(store.snapshot().canUndo).toBe(false);
    expect(await store.undo()).toBe(false);
  });

  it("forgets undo after a deletion, and after a failed edit has nothing to undo", async () => {
    const { api, store, rent } = await setup();
    api.failNext = true;
    await store.run(new edits.AssignAmountCommand(P, rent(), 50));
    expect(store.snapshot().canUndo).toBe(false);
    await store.run(new edits.AssignAmountCommand(P, rent(), 50));
    expect(store.snapshot().canUndo).toBe(true);
    await store.run(new RemoveLineCommand(P, "incomes", 1));
    expect(store.snapshot().canUndo).toBe(false);
  });

  it("tells a missing month from a server that can't be reached", async () => {
    const api = new FakeApi();
    api.month = async () => {
      throw new ApiError(404, "none");
    };
    const store = new BudgetStore(P, api);
    await store.load();
    expect(store.snapshot().status).toBe("missing");
    api.month = async () => {
      throw new ApiError(0, "down");
    };
    const other = new BudgetStore(P, api);
    await other.load();
    expect(other.snapshot()).toMatchObject({ status: "failed", error: "down" });
  });
});

describe("TransferStore", () => {
  const file: ExportFile = {
    format: "budget-export",
    version: 3,
    exportedAt: "2026-12-01T10:20:30.000Z",
    months: [],
    accounts: [],
    transactions: [],
    rules: [],
    cash: [],
  };
  function setup() {
    const api = new FakeApi();
    const stores = new StoreRegistry(api);
    const save = vi.fn();
    api.exportAll = vi.fn(async () => file);
    api.previewImport = vi.fn(async () => ({
      added: [],
      existing: [P],
      newTransactions: 0,
      newCash: 0,
    }));
    api.importFile = vi.fn(async () => ({
      added: [],
      replaced: [P],
      kept: [],
      transactions: 0,
      cash: 0,
    }));
    return { api, stores, save, transfer: new TransferStore(api, stores, save) };
  }
  const blob = new Blob([JSON.stringify(file)]);

  it("waits for edits being saved before exporting", async () => {
    const { api, stores, save, transfer } = setup();
    let open = () => {};
    api.gate = new Promise((resolve) => (open = resolve));
    const store = stores.budget(P);
    await store.load();
    const edit = store.run(new RemoveLineCommand(P, "expenses", 3));
    api.remove = async () => {
      await api.gate;
      return api.month_;
    };
    const exporting = transfer.export();
    await new Promise((resolve) => setTimeout(resolve));
    expect(api.exportAll).not.toHaveBeenCalled();
    open();
    await Promise.all([edit, exporting]);
    expect(save).toHaveBeenCalledWith("budget-export-2026-12-01T102030.json", expect.any(String));
    expect(JSON.parse(save.mock.calls[0]![1])).toEqual(file);
  });

  it("replaces nothing unless chosen, and forgets old months after importing", async () => {
    const { api, stores, transfer } = setup();
    const before = stores.budget(P);
    await transfer.choose(blob);
    expect(transfer.snapshot()).toMatchObject({ preview: { existing: [P] }, replace: [] });
    expect(api.importFile).not.toHaveBeenCalled();
    transfer.setReplace(P, true);
    await transfer.import();
    expect(api.importFile).toHaveBeenCalledWith({ file, replace: [P] });
    expect(stores.budget(P)).not.toBe(before);
    expect(transfer.snapshot()).toMatchObject({ preview: null, result: { replaced: [P] } });
  });

  it("reports a file that is not JSON, and forgets the file chosen before it", async () => {
    const { api, transfer } = setup();
    await transfer.choose(blob);
    await transfer.choose(new Blob(["nope"]));
    expect(transfer.snapshot()).toMatchObject({
      error: "This is not a budget export.",
      preview: null,
      busy: false,
    });
    await transfer.import();
    expect(api.importFile).not.toHaveBeenCalled();
  });

  it("keeps the choices when an import fails, so it can be tried again", async () => {
    const { api, transfer } = setup();
    await transfer.choose(blob);
    transfer.setReplace(P, true);
    api.importFile = async () => {
      throw new ApiError(0, "Can't reach the budget server.");
    };
    await transfer.import();
    expect(transfer.snapshot()).toMatchObject({
      error: "Can't reach the budget server.",
      replace: [P],
    });
  });
});

describe("SessionStore", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (status: number, body: object | null) =>
    vi.stubGlobal("fetch", async () => new Response(body && JSON.stringify(body), { status }));

  it("asks for the password when the server requires it, and when a session ends", async () => {
    const api = new ApiClient();
    const session = new SessionStore(api);
    answer(200, { needsSignIn: true, signedIn: false });
    await session.check();
    expect(session.snapshot().status).toBe("signed-out");
    answer(401, { message: "That password is not right." });
    await session.signIn("x");
    expect(session.snapshot()).toMatchObject({
      status: "signed-out",
      error: "That password is not right.",
      busy: false,
    });
    answer(204, null);
    await session.signIn("y");
    expect(session.snapshot().status).toBe("signed-in");
    answer(401, { message: "Sign in to continue." });
    await expect(api.months()).rejects.toThrow("Sign in");
    expect(session.snapshot().status).toBe("signed-out");
  });

  it("goes straight in when there is no password", async () => {
    const session = new SessionStore(new ApiClient());
    answer(200, { needsSignIn: false, signedIn: true });
    await session.check();
    expect(session.snapshot()).toMatchObject({ status: "signed-in", canSignOut: false });
  });

  it("does not show the app when the server can't be reached", async () => {
    const session = new SessionStore(new ApiClient());
    answer(500, {});
    await session.check();
    expect(session.snapshot().status).toBe("failed");
  });
});

describe("TransactionsStore", () => {
  const view = (link: TransactionsView["transactions"][0]["link"] = null): TransactionsView => ({
    period: P,
    choices: {
      expenses: [{ id: 3, name: "Rent", category: "Home", currency: "USD" }],
      incomes: [],
    },
    transactions: [
      {
        id: 9,
        date: "2026-12-02",
        payee: "Landlord",
        description: "RENT",
        amount: 40_000,
        category: "Bills",
        cash: null,
        account: { id: 1, name: "Checking", number: "2222", institution: "Bank" },
        link,
        suggestion: link ? null : { kind: "expense", id: 3 },
      },
    ],
  });

  it("shows a link at once, and keeps the server's answer", async () => {
    const api = new ApiClient();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    api.transactions = async () => view();
    api.linkTransaction = async (_id, link) => {
      await gate;
      return view(link);
    };
    const store = new TransactionsStore(P, api);
    await store.load();
    const saved = store.link(9, { kind: "expense", id: 3 });
    expect(store.snapshot()).toMatchObject({ saving: true });
    expect(store.snapshot().view!.transactions[0]).toMatchObject({
      link: { kind: "expense", id: 3 },
      suggestion: null,
    });
    release();
    expect(await saved).toBe(true);
    expect(store.snapshot()).toMatchObject({ saving: false, error: null });
  });

  it("puts a refused link back, and says why", async () => {
    const api = new ApiClient();
    api.transactions = async () => view();
    api.acceptSuggestions = async () => {
      throw new ApiError(409, "December 2026 has no budget yet.");
    };
    const store = new TransactionsStore(P, api);
    await store.load();
    expect(await store.acceptSuggestions()).toBe(false);
    expect(store.snapshot().view!.transactions[0]!.link).toBeNull();
    expect(store.snapshot().error).toBe("December 2026 has no budget yet.");
  });
});

describe("CashStore", () => {
  const amounts = { USD: 0, MXN: 0 };
  const cashView = (period = P): CashView => ({
    period,
    onHand: { USD: 0, MXN: 50_000 },
    withdrawn: amounts,
    spent: amounts,
    added: amounts,
    withdrawals: [],
    entries: [
      {
        id: 4,
        kind: "spent",
        date: `${period}-05`,
        description: "Tacos",
        amount: 15_000,
        currency: "MXN",
        expense: null,
      },
    ],
    expenses: [{ id: 3, name: "Rent", category: "Home", currency: "USD" }],
  });
  function setup() {
    const api = new ApiClient();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    api.cash = vi.fn(async (period: string) => cashView(period));
    api.updateCash = vi.fn(async () => {
      await gate;
      return {
        ...cashView(),
        entries: [{ ...cashView().entries[0]!, expense: { id: 3, name: "Rent" } }],
      };
    });
    return { api, release, store: new CashStore(P, api) };
  }

  it("shows a new line at once, then the server's totals", async () => {
    const { store, release } = setup();
    await store.load();
    const saved = store.update(4, { expenseId: 3 });
    expect(store.snapshot()).toMatchObject({
      saving: true,
      view: { entries: [{ expense: { id: 3, name: "Rent" } }] },
    });
    release();
    expect(await saved).toBe(true);
    expect(store.snapshot()).toMatchObject({ saving: false, error: null });
  });

  it("puts a refused change back, and says why", async () => {
    const { api, store } = setup();
    await store.load();
    api.removeCash = async () => {
      throw new ApiError(409, "Refused");
    };
    expect(await store.remove(4)).toBe(false);
    expect(store.snapshot()).toMatchObject({ error: "Refused", view: { entries: [{ id: 4 }] } });
  });

  it("stays on its month when an entry moves to another one", async () => {
    const { api, store } = setup();
    await store.load();
    api.updateCash = vi.fn(async () => cashView("2027-01"));
    await store.update(4, { date: "2027-01-02" });
    expect(store.snapshot().view?.period).toBe(P);
    expect(api.cash).toHaveBeenCalledTimes(2);
  });
  it("has the budget of each month it touched read again, so lines show the cash", async () => {
    const { api } = setup();
    api.month = vi.fn(async (period: string) => ({ ...sample(), period }));
    api.summary = vi.fn(async () => []);
    api.updateCash = vi.fn(async () => cashView("2027-01"));
    const stores = new StoreRegistry(api);
    const december = stores.budget(P);
    const january = stores.budget("2027-01");
    await stores.dashboard.load(P);
    await stores.cash(P).load();
    await stores.cash(P).update(4, { date: "2027-01-02" });
    await stores.settled();
    expect(
      vi
        .mocked(api.month)
        .mock.calls.map(([period]) => period)
        .sort(),
    ).toEqual(["2026-12", "2027-01"]);
    expect(december.snapshot().month?.period).toBe(P);
    expect(january.snapshot().month?.period).toBe("2027-01");
    expect(api.summary).toHaveBeenCalledTimes(2);
    // A month nobody opened is left for when it is shown.
    expect(stores.budget("2027-02").snapshot().status).toBe("loading");
  });
});
