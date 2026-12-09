import { createContext, useContext, useSyncExternalStore } from "react";
import type { Observable } from "@/state/observable";
import type { Preferences } from "@/state/preferences";
import type { SessionStore } from "@/state/session-store";
import type { StatementStore } from "@/state/statement-store";
import type { StoreRegistry } from "@/state/store-registry";
import type { SyncStore } from "@/state/sync-store";
import type { TransferStore } from "@/state/transfer-store";
import type { TripStore } from "@/state/trip-store";

export interface AppServices {
  stores: StoreRegistry;
  preferences: Preferences;
  transfer: TransferStore;
  session: SessionStore;
  statements: StatementStore;
  sync: SyncStore;
  trips: TripStore;
}

export const AppContext = createContext<AppServices | null>(null);

export function useApp(): AppServices {
  const services = useContext(AppContext);
  if (!services) throw new Error("AppContext is missing.");
  return services;
}

export function useObservable<S>(observable: Observable<S>): S {
  return useSyncExternalStore(observable.subscribe, observable.snapshot);
}
