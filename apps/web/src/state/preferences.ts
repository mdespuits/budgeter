import type { Currency } from "@budget/core";
import { Observable } from "./observable";

interface PreferenceState {
  currency: Currency;
  theme: "dark" | "light";
  /** The currency cash is usually paid in, for the next entry. */
  cashCurrency: Currency;
}

/** Per-browser display choices. Budget data is never kept here. */
export class Preferences extends Observable<PreferenceState> {
  private static readonly KEY = "budget-preferences";

  constructor() {
    super(Preferences.read());
    this.apply();
  }

  showIn(currency: Currency): void {
    this.save({ currency });
  }

  payCashIn(cashCurrency: Currency): void {
    if (cashCurrency !== this.snapshot().cashCurrency) this.save({ cashCurrency });
  }

  toggleTheme(): void {
    this.save({ theme: this.snapshot().theme === "dark" ? "light" : "dark" });
  }

  private save(change: Partial<PreferenceState>): void {
    this.publish(change);
    this.apply();
    try {
      localStorage.setItem(Preferences.KEY, JSON.stringify(this.snapshot()));
    } catch {
      // Storage is off: the choice lasts for this visit.
    }
  }

  private apply(): void {
    document.documentElement.classList.toggle("dark", this.snapshot().theme === "dark");
  }

  private static read(): PreferenceState {
    let saved: Partial<PreferenceState> = {};
    try {
      saved = JSON.parse(localStorage.getItem(Preferences.KEY) ?? "{}") ?? {};
    } catch {
      // Unreadable: use the defaults.
    }
    const dark = matchMedia("(prefers-color-scheme: dark)").matches;
    return {
      currency: saved.currency === "MXN" ? "MXN" : "USD",
      theme: saved.theme ?? (dark ? "dark" : "light"),
      cashCurrency: saved.cashCurrency === "USD" ? "USD" : "MXN",
    };
  }
}
