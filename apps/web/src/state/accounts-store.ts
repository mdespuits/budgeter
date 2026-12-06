import type { AccountView } from "@budget/core";
import type { ApiClient } from "@/api/api-client";
import { Observable } from "./observable";

interface AccountsState {
  accounts: AccountView[];
  error: string | null;
}

export class AccountsStore extends Observable<AccountsState> {
  constructor(private readonly api: ApiClient) {
    super({ accounts: [], error: null });
  }

  async load(): Promise<void> {
    try {
      this.publish({ accounts: await this.api.accounts(), error: null });
    } catch (error) {
      this.publish({ error: error instanceof Error ? error.message : "Something went wrong." });
    }
  }
}
