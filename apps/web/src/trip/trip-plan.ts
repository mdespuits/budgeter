import { InvalidValueError } from "@budget/core";
import { z } from "zod";
import { mulDiv } from "./cost-range";
import { type TripEstimate, TripEstimator } from "./trip-estimate";
import {
  DEFAULT_RATES,
  PEAK_MONTHS,
  type RateKey,
  SHOULDER_MONTHS,
  type TripRates,
} from "./trip-rates";

export const SEASONS = ["off", "shoulder", "peak"] as const;
export type Season = (typeof SEASONS)[number];
export const LODGING_TYPES = ["hotel", "airbnb", "family"] as const;
export type LodgingType = (typeof LODGING_TYPES)[number];
export const VEHICLE_CLASSES = ["compact", "midsize", "fullsize", "suv", "minivan"] as const;
export type VehicleClass = (typeof VEHICLE_CLASSES)[number];
export const PAY_SCHEDULES = ["week", "two-weeks", "half-month", "month"] as const;
export type PaySchedule = (typeof PAY_SCHEDULES)[number];

/** Whole US cents, up to $100,000 for one number. */
const cents = z.number().int().min(0).max(10_000_000);
const whole = (max: number) => z.number().int().min(0).max(max);
const id = z.string().min(1).max(40);
const place = z.string().trim().max(80);

const flightSchema = z.strictObject({
  kind: z.literal("flight"),
  id,
  from: place,
  to: place,
  roundTrip: z.boolean(),
  /** Per seat, for the whole leg: a round trip's fare covers both ways. */
  fare: cents,
  /** Checked bags each way, for the whole party. */
  bags: whole(50),
  booked: z.boolean(),
});
const driveSchema = z.strictObject({
  kind: z.literal("drive"),
  id,
  from: place,
  to: place,
  miles: whole(10_000),
});
const staySchema = z.strictObject({
  id,
  place,
  nights: whole(365),
  type: z.enum(LODGING_TYPES),
  /** Null uses the default rate for the type and season. */
  nightly: cents.nullable(),
  booked: z.boolean(),
});
const rentalSchema = z.strictObject({
  days: whole(365),
  vehicle: z.enum(["auto", ...VEHICLE_CLASSES]),
  /** Null uses the default rate for the class and season. */
  daily: cents.nullable(),
  carSeats: z.enum(["rent", "bring"]),
  booked: z.boolean(),
});
const extraSchema = z
  .strictObject({ id, name: z.string().trim().min(1).max(80), cost: cents, upTo: cents.nullable() })
  .refine((extra) => extra.upTo === null || extra.upTo >= extra.cost, {
    message: "“Up to” can't be less than the cost.",
  });

const ratesSchema = z
  .strictObject(
    Object.fromEntries(Object.keys(DEFAULT_RATES).map((key) => [key, cents])) as Record<
      RateKey,
      typeof cents
    >,
  )
  .superRefine((rates, context) => {
    for (const key of [
      "mpgTenths",
      "maxMilesPerDay",
      "maxMilesPerDayLittleKids",
      "peoplePerRoom",
    ] as const) {
      if (rates[key] === 0)
        context.addIssue({ code: "custom", message: "This can't be zero.", path: [key] });
    }
    for (const key of Object.keys(rates) as RateKey[]) {
      if (key.endsWith("LowPercent") && rates[key] > 100) {
        context.addIssue({ code: "custom", message: "Low can't be more than 100%.", path: [key] });
      }
      if (key.endsWith("HighPercent") && rates[key] < 100) {
        context.addIssue({ code: "custom", message: "High can't be less than 100%.", path: [key] });
      }
    }
  });

const tripSchema = z.strictObject({
  version: z.literal(1),
  id,
  name: z.string().trim().min(1, "Enter a name.").max(80, "Use 80 characters or fewer."),
  /** The day the trip starts, and the date to have the money by. */
  startDate: z.iso.date(),
  season: z.enum(["auto", ...SEASONS]),
  travelers: z.strictObject({
    adults: z.number().int().min(1, "Someone has to go.").max(20),
    childAges: z.array(whole(17)).max(20),
  }),
  legs: z.array(z.discriminatedUnion("kind", [flightSchema, driveSchema])).max(40),
  stays: z.array(staySchema).max(40),
  rental: rentalSchema.nullable(),
  extras: z.array(extraSchema).max(40),
  rates: ratesSchema,
  /** Spent after the trip, by cost line key. */
  actuals: z.record(z.string().max(80), cents),
  saving: z.strictObject({ payEvery: z.enum(PAY_SCHEDULES), saved: cents }),
  /** The last number used to make ids for legs, stays and extras. */
  serial: z.number().int().min(0),
});

export type TripSnapshot = z.infer<typeof tripSchema>;
export type FlightLeg = z.infer<typeof flightSchema>;
export type DriveLeg = z.infer<typeof driveSchema>;
export type Leg = FlightLeg | DriveLeg;
export type Stay = z.infer<typeof staySchema>;
export type RentalCar = z.infer<typeof rentalSchema>;
export type Extra = z.infer<typeof extraSchema>;

type Changes<T> = Partial<Omit<T, "id" | "kind">>;

/**
 * A trip being planned: who goes, how they get there and where they sleep. It
 * is immutable. Every change returns a new plan, checked whole, so an invalid
 * plan cannot exist. It never leaves the browser.
 */
export class TripPlan {
  private constructor(private readonly data: TripSnapshot) {}

  static start(
    id: string,
    name: string,
    startDate: string,
    rates: TripRates = DEFAULT_RATES,
  ): TripPlan {
    return TripPlan.restore({
      version: 1,
      id,
      name,
      startDate,
      season: "auto",
      travelers: { adults: 1, childAges: [] },
      legs: [],
      stays: [],
      rental: null,
      extras: [],
      rates: { ...rates },
      actuals: {},
      saving: { payEvery: "two-weeks", saved: 0 },
      serial: 0,
    });
  }

  /** Memento: reads a snapshot back, refusing anything that isn't a valid trip. */
  static restore(snapshot: unknown): TripPlan {
    const raw = snapshot as Partial<TripSnapshot> | null;
    // Rates added to the defaults file since this trip was saved start at their default.
    const filled =
      raw && typeof raw === "object" ? { ...raw, rates: { ...DEFAULT_RATES, ...raw.rates } } : raw;
    const result = tripSchema.safeParse(filled);
    if (!result.success) {
      const issue = result.error.issues[0]!;
      throw new InvalidValueError(issue.message);
    }
    return new TripPlan(result.data);
  }

  snapshot(): TripSnapshot {
    return structuredClone(this.data);
  }

  /** Prototype: the same plan under a new id, with nothing spent yet. */
  copy(id: string, name: string): TripPlan {
    return TripPlan.restore({ ...this.snapshot(), id, name, actuals: {} });
  }

  get id(): string {
    return this.data.id;
  }
  get name(): string {
    return this.data.name;
  }
  get startDate(): string {
    return this.data.startDate;
  }
  get chosenSeason(): TripSnapshot["season"] {
    return this.data.season;
  }
  get travelers(): Readonly<TripSnapshot["travelers"]> {
    return this.data.travelers;
  }
  get legs(): readonly Leg[] {
    return this.data.legs;
  }
  get stays(): readonly Stay[] {
    return this.data.stays;
  }
  get rental(): Readonly<RentalCar> | null {
    return this.data.rental;
  }
  get extras(): readonly Extra[] {
    return this.data.extras;
  }
  get rates(): Readonly<TripRates> {
    return this.data.rates;
  }
  get actuals(): Readonly<Record<string, number>> {
    return this.data.actuals;
  }
  get saving(): Readonly<TripSnapshot["saving"]> {
    return this.data.saving;
  }

  /** The season prices are set by: the one chosen, or the one the start date falls in. */
  season(): Season {
    if (this.data.season !== "auto") return this.data.season;
    const month = Number(this.data.startDate.slice(5, 7));
    if (PEAK_MONTHS.includes(month)) return "peak";
    return SHOULDER_MONTHS.includes(month) ? "shoulder" : "off";
  }

  estimate(): TripEstimate {
    return TripEstimator.estimate(this);
  }

  /** How much the season raises default rates, as a percentage. */
  seasonPercent(): number {
    const season = this.season();
    return season === "peak"
      ? this.rates.peakPercent
      : season === "shoulder"
        ? this.rates.shoulderPercent
        : 100;
  }

  /** A default rate, raised for the season. */
  seasonal(key: RateKey): number {
    return mulDiv(this.rates[key], this.seasonPercent(), 100);
  }

  /** The rental's class: the one chosen, or the automatic one. */
  vehicle(): VehicleClass {
    const chosen = this.rental?.vehicle ?? "auto";
    return chosen === "auto" ? this.autoVehicle() : chosen;
  }

  /** A class big enough for everyone going. */
  autoVehicle(): VehicleClass {
    const people = this.travelers.adults + this.travelers.childAges.length;
    return people >= this.rates.minivanFrom ? "minivan" : people === 5 ? "fullsize" : "midsize";
  }

  rename(name: string): TripPlan {
    return this.with({ name });
  }

  departOn(startDate: string): TripPlan {
    return this.with({ startDate });
  }

  priceAs(season: TripSnapshot["season"]): TripPlan {
    return this.with({ season });
  }

  bring(adults: number, childAges: number[]): TripPlan {
    return this.with({ travelers: { adults, childAges } });
  }

  addFlight(): TripPlan {
    const [next, id] = this.nextId("leg");
    return next.with({
      legs: [
        ...this.legs,
        {
          kind: "flight",
          id,
          ...this.continuing(),
          roundTrip: false,
          fare: 0,
          bags: 0,
          booked: false,
        },
      ],
    });
  }

  addDrive(): TripPlan {
    const [next, id] = this.nextId("leg");
    return next.with({
      legs: [...this.legs, { kind: "drive", id, ...this.continuing(), miles: 0 }],
    });
  }

  reviseLeg(legId: string, changes: Changes<FlightLeg> | Changes<DriveLeg>): TripPlan {
    return this.with({ legs: TripPlan.revise(this.legs, legId, changes) });
  }

  moveLeg(legId: string, by: -1 | 1): TripPlan {
    return this.with({ legs: TripPlan.move(this.legs, legId, by) });
  }

  removeLeg(legId: string): TripPlan {
    return this.with({ legs: this.legs.filter((leg) => leg.id !== legId) });
  }

  addStay(type: LodgingType = "hotel"): TripPlan {
    const [next, id] = this.nextId("stay");
    const place = this.legs.at(-1)?.to ?? "";
    return next.with({
      stays: [...this.stays, { id, place, nights: 1, type, nightly: null, booked: false }],
    });
  }

  reviseStay(stayId: string, changes: Changes<Stay>): TripPlan {
    return this.with({ stays: TripPlan.revise(this.stays, stayId, changes) });
  }

  moveStay(stayId: string, by: -1 | 1): TripPlan {
    return this.with({ stays: TripPlan.move(this.stays, stayId, by) });
  }

  removeStay(stayId: string): TripPlan {
    return this.with({ stays: this.stays.filter((stay) => stay.id !== stayId) });
  }

  rentCar(days = 1): TripPlan {
    return this.with({
      rental: { days, vehicle: "auto", daily: null, carSeats: "rent", booked: false },
    });
  }

  reviseRental(changes: Partial<RentalCar>): TripPlan {
    if (!this.rental) throw new InvalidValueError("This trip has no rental car.");
    return this.with({ rental: { ...this.rental, ...changes } });
  }

  dropRental(): TripPlan {
    return this.with({ rental: null });
  }

  addExtra(name: string, cost: number, upTo: number | null = null): TripPlan {
    const [next, id] = this.nextId("extra");
    return next.with({ extras: [...this.extras, { id, name, cost, upTo }] });
  }

  reviseExtra(extraId: string, changes: Changes<Extra>): TripPlan {
    return this.with({ extras: TripPlan.revise(this.extras, extraId, changes) });
  }

  removeExtra(extraId: string): TripPlan {
    return this.with({ extras: this.extras.filter((extra) => extra.id !== extraId) });
  }

  changeRate(key: RateKey, value: number): TripPlan {
    return this.with({ rates: { ...this.rates, [key]: value } });
  }

  /** Puts back the rates from the defaults file. Inputs typed for this trip stay. */
  resetRates(rates: TripRates = DEFAULT_RATES): TripPlan {
    return this.with({ rates: { ...rates } });
  }

  /** Records what a cost line really came to. Null clears it. */
  recordActual(lineKey: string, spent: number | null): TripPlan {
    const { [lineKey]: _, ...others } = this.actuals;
    return this.with({ actuals: spent === null ? others : { ...others, [lineKey]: spent } });
  }

  planSaving(changes: Partial<TripSnapshot["saving"]>): TripPlan {
    return this.with({ saving: { ...this.saving, ...changes } });
  }

  private with(changes: Partial<TripSnapshot>): TripPlan {
    return TripPlan.restore({ ...this.data, ...changes });
  }

  private nextId(prefix: string): [TripPlan, string] {
    const serial = this.data.serial + 1;
    return [new TripPlan({ ...this.data, serial }), `${prefix}-${serial}`];
  }

  /** A new leg starts where the last one ended. */
  private continuing(): { from: string; to: string } {
    return { from: this.legs.at(-1)?.to ?? "", to: "" };
  }

  private static revise<T extends { id: string }>(
    items: readonly T[],
    id: string,
    changes: object,
  ): T[] {
    if (!items.some((item) => item.id === id)) throw new InvalidValueError("That line is gone.");
    return items.map((item) => (item.id === id ? { ...item, ...changes } : item));
  }

  private static move<T extends { id: string }>(items: readonly T[], id: string, by: -1 | 1): T[] {
    const from = items.findIndex((item) => item.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= items.length) return [...items];
    const moved = [...items];
    [moved[from], moved[to]] = [moved[to]!, moved[from]!];
    return moved;
  }
}
