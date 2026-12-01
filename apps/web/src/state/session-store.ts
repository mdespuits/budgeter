import { type ApiClient, ApiError } from "@/api/api-client";
import { Observable } from "./observable";

export interface SessionState {
  status: "checking" | "signed-in" | "signed-out" | "failed";
  /** False when the app runs on this machine only and has no password. */
  canSignOut: boolean;
  busy: boolean;
  error: string | null;
}

/** Whether this browser may see the budget. */
export class SessionStore extends Observable<SessionState> {
  constructor(private readonly api: ApiClient) {
    super({ status: "checking", canSignOut: false, busy: false, error: null });
    api.onUnauthorized = () => this.publish({ status: "signed-out" });
  }

  async check(): Promise<void> {
    this.publish({ status: "checking", error: null });
    try {
      const { needsSignIn, signedIn } = await this.api.session();
      this.publish({ status: signedIn ? "signed-in" : "signed-out", canSignOut: needsSignIn });
    } catch (error) {
      this.publish({ status: "failed", error: this.message(error) });
    }
  }

  async signIn(password: string): Promise<void> {
    this.publish({ busy: true, error: null });
    try {
      await this.api.signIn(password);
      this.publish({ status: "signed-in", canSignOut: true });
    } catch (error) {
      this.publish({ error: this.message(error) });
    } finally {
      this.publish({ busy: false });
    }
  }

  /** Resolves to whether the server ended the session. */
  async signOut(): Promise<boolean> {
    try {
      await this.api.signOut();
      return true;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      return false;
    }
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : "Something went wrong.";
  }
}
