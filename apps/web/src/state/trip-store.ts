import { TripPlan } from "@/trip/trip-plan";
import { DEFAULT_RATES, type TripRates } from "@/trip/trip-rates";
import { Observable } from "./observable";

/** Where trips are kept. Only ever this browser: trips are never sent to the server. */
export abstract class TripStorage {
  abstract read(): unknown[];
  abstract write(trips: unknown[]): void;
}

export class BrowserTripStorage extends TripStorage {
  private static readonly KEY = "budget-trips";

  read(): unknown[] {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(BrowserTripStorage.KEY) ?? "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  write(trips: unknown[]): void {
    localStorage.setItem(BrowserTripStorage.KEY, JSON.stringify(trips));
  }
}

export class MemoryTripStorage extends TripStorage {
  constructor(public saved: unknown[] = []) {
    super();
  }

  read(): unknown[] {
    return structuredClone(this.saved);
  }

  write(trips: unknown[]): void {
    this.saved = structuredClone(trips);
  }
}

export interface TripState {
  trips: TripPlan[];
  /** Saved entries this version can't read. They are kept, not deleted. */
  unreadable: number;
  error: string | null;
}

/** The planned trips, saved in this browser after every change. */
export class TripStore extends Observable<TripState> {
  private kept: unknown[];

  constructor(
    private readonly storage: TripStorage,
    private readonly rates: TripRates = DEFAULT_RATES,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {
    const trips: TripPlan[] = [];
    const kept: unknown[] = [];
    for (const saved of storage.read()) {
      try {
        trips.push(TripPlan.restore(saved));
      } catch {
        kept.push(saved);
      }
    }
    super({ trips, unreadable: kept.length, error: null });
    this.kept = kept;
  }

  find(id: string): TripPlan | undefined {
    return this.snapshot().trips.find((trip) => trip.id === id);
  }

  /** Starts a trip. Returns its id, or null when the name or date was refused. */
  plan(name: string, startDate: string): string | null {
    return this.attempt(() => {
      const trip = TripPlan.start(this.newId(), name, startDate, this.rates);
      this.save([...this.snapshot().trips, trip]);
      return trip.id;
    });
  }

  duplicate(id: string): string | null {
    const trip = this.find(id);
    if (!trip) return null;
    return this.attempt(() => {
      const copy = trip.copy(this.newId(), `${trip.name} (copy)`.slice(0, 80));
      this.save([...this.snapshot().trips, copy]);
      return copy.id;
    });
  }

  remove(id: string): void {
    this.save(this.snapshot().trips.filter((trip) => trip.id !== id));
  }

  /** Applies one edit to a trip. A refused edit changes nothing and says why. */
  change(id: string, edit: (trip: TripPlan) => TripPlan): boolean {
    return (
      this.attempt(() => {
        const trips = this.snapshot().trips.map((trip) => (trip.id === id ? edit(trip) : trip));
        this.save(trips);
        return true;
      }) ?? false
    );
  }

  dismissError(): void {
    this.publish({ error: null });
  }

  private attempt<T>(task: () => T): T | null {
    this.publish({ error: null });
    try {
      return task();
    } catch (error) {
      this.publish({ error: error instanceof Error ? error.message : "That change wasn't saved." });
      return null;
    }
  }

  private save(trips: TripPlan[]): void {
    try {
      this.storage.write([...trips.map((trip) => trip.snapshot()), ...this.kept]);
    } catch {
      this.publish({
        trips,
        error: "This browser isn't saving trips, so changes last only until you leave.",
      });
      return;
    }
    this.publish({ trips });
  }
}
