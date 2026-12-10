import type {
  AccountView,
  CashReceived,
  CashView,
  CreateCashEntry,
  UpdateCashEntry,
  LinkInput,
  StatementSummary,
  MatchSyncedAccount,
  SyncRunResult,
  SyncRemovalPreview,
  SyncRemovalResult,
  SyncTrigger,
  SyncView,
  StatementUpload,
  TransactionsView,
  CreateCategory,
  CreateExpense,
  CreateIncome,
  CreateMonth,
  ExportFile,
  ImportPreview,
  ImportRequest,
  ImportResult,
  MonthListItem,
  MonthSummaryView,
  MonthView,
  SessionView,
  UpdateCategory,
  UpdateExpense,
  UpdateIncome,
} from "@budget/core";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The only class that talks to the server. */
export class ApiClient {
  constructor(private readonly base = "/api") {}

  /** Called when the server says nobody is signed in. */
  onUnauthorized: () => void = () => {};

  session(): Promise<SessionView> {
    return this.send("GET", "/session");
  }

  signIn(password: string): Promise<void> {
    return this.send("POST", "/session", { password });
  }

  signOut(): Promise<void> {
    return this.send("DELETE", "/session");
  }

  months(): Promise<MonthListItem[]> {
    return this.send("GET", "/months");
  }

  month(period: string): Promise<MonthView> {
    return this.send("GET", `/months/${period}`);
  }

  createMonth(body: CreateMonth): Promise<MonthView> {
    return this.send("POST", "/months", body);
  }

  changeRate(period: string, rate: number): Promise<MonthView> {
    return this.send("PATCH", `/months/${period}`, { rate });
  }

  deleteMonth(period: string): Promise<void> {
    return this.send("DELETE", `/months/${period}`);
  }

  copyToNext(period: string): Promise<MonthView> {
    return this.send("POST", `/months/${period}/copy`);
  }

  addIncome(period: string, body: CreateIncome): Promise<MonthView> {
    return this.send("POST", `/months/${period}/incomes`, body);
  }

  addCategory(period: string, body: CreateCategory): Promise<MonthView> {
    return this.send("POST", `/months/${period}/categories`, body);
  }

  addExpense(period: string, categoryId: number, body: CreateExpense): Promise<MonthView> {
    return this.send("POST", `/months/${period}/categories/${categoryId}/expenses`, body);
  }

  update(
    period: string,
    kind: LineKind,
    id: number,
    body: UpdateIncome | UpdateCategory | UpdateExpense,
  ): Promise<MonthView> {
    return this.send("PATCH", `/months/${period}/${kind}/${id}`, body);
  }

  remove(period: string, kind: LineKind, id: number): Promise<MonthView> {
    return this.send("DELETE", `/months/${period}/${kind}/${id}`);
  }

  summary(from: string, to: string): Promise<MonthSummaryView[]> {
    return this.send("GET", `/summary?from=${from}&to=${to}`);
  }

  exportAll(): Promise<ExportFile> {
    return this.send("GET", "/export");
  }

  previewImport(file: ExportFile): Promise<ImportPreview> {
    return this.send("POST", "/import/preview", file);
  }

  importFile(body: ImportRequest): Promise<ImportResult> {
    return this.send("POST", "/import", body);
  }

  accounts(): Promise<AccountView[]> {
    return this.send("GET", "/accounts");
  }

  syncStatus(): Promise<SyncView> {
    return this.send("GET", "/sync");
  }

  connectSync(setupCode: string): Promise<SyncRunResult> {
    return this.send("POST", "/sync/connect", { setupCode });
  }

  disconnectSync(): Promise<SyncView> {
    return this.send("DELETE", "/sync/connect");
  }

  matchSyncedAccount(id: number, body: MatchSyncedAccount): Promise<SyncView> {
    return this.send("PATCH", `/sync/accounts/${id}`, body);
  }

  previewSyncRemoval(account: number | null): Promise<SyncRemovalPreview> {
    return this.send("POST", "/sync/removal/preview", { account });
  }

  removeSynced(account: number | null): Promise<SyncRemovalResult> {
    return this.send("POST", "/sync/removal", { account });
  }

  sync(trigger: SyncTrigger): Promise<SyncRunResult> {
    return this.send("POST", "/sync", { trigger });
  }

  previewStatement(body: StatementUpload): Promise<StatementSummary> {
    return this.send("POST", "/statements/preview", body);
  }

  importStatement(body: StatementUpload): Promise<StatementSummary> {
    return this.send("POST", "/statements", body);
  }

  transactions(period: string): Promise<TransactionsView> {
    return this.send("GET", `/transactions?period=${period}`);
  }

  linkTransaction(id: number, link: LinkInput | null): Promise<TransactionsView> {
    return this.send("PATCH", `/transactions/${id}`, { link });
  }

  acceptSuggestions(period: string): Promise<TransactionsView> {
    return this.send("POST", "/transactions/accept", { period });
  }

  removeTransaction(id: number): Promise<TransactionsView> {
    return this.send("DELETE", `/transactions/${id}`);
  }

  cash(period: string): Promise<CashView> {
    return this.send("GET", `/cash?period=${period}`);
  }

  addCash(body: CreateCashEntry): Promise<CashView> {
    return this.send("POST", "/cash/entries", body);
  }

  updateCash(id: number, body: UpdateCashEntry): Promise<CashView> {
    return this.send("PATCH", `/cash/entries/${id}`, body);
  }

  removeCash(id: number): Promise<CashView> {
    return this.send("DELETE", `/cash/entries/${id}`);
  }

  receiveCash(transactionId: number, body: CashReceived): Promise<CashView> {
    return this.send("PATCH", `/cash/withdrawals/${transactionId}`, body);
  }

  private async send<T>(method: string, path: string, body?: object): Promise<T> {
    let response: Response;
    try {
      response = await fetch(this.base + path, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(0, "Can't reach the budget server.");
    }
    const data = response.status === 204 ? undefined : await response.json().catch(() => null);
    if (response.status === 401 && path !== "/session") this.onUnauthorized();
    if (!response.ok) {
      throw new ApiError(response.status, data?.message ?? "Something went wrong on the server.");
    }
    return data as T;
  }
}

export type LineKind = "incomes" | "categories" | "expenses";
