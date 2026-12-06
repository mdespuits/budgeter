import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryTripStorage, TripStore } from "@/state/trip-store";
import { CostRange, mulDiv } from "@/trip/cost-range";
import { adviseSaving } from "@/trip/saving-plan";
import { TripPlan } from "@/trip/trip-plan";
import { DEFAULT_RATES } from "@/trip/trip-rates";
import { familySummerTrip } from "./fixtures/family-summer-trip";

const line = (plan: TripPlan, key: string) => plan.estimate().lines.find((l) => l.key === key)!;
const drive = (miles: number, childAges: number[] = []) => {
  const plan = TripPlan.start("t", "Drive", "2027-01-10").bring(2, childAges).addDrive();
  return plan.reviseLeg(plan.legs[0]!.id, { from: "A", to: "B", miles });
};

describe("the family summer trip", () => {
  const estimate = familySummerTrip().estimate();

  it("comes to about $15,200 expected, with 10% contingency", () => {
    expect(estimate.contingencyPercent).toBe(10);
    expect(estimate.total.expected).toBeGreaterThan(1_500_000);
    expect(estimate.total.expected).toBeLessThan(1_540_000);
  });

  it("adds up in every column", () => {
    for (const column of ["low", "expected", "high"] as const) {
      const sum = estimate.lines.reduce((total, l) => total + l.range[column], 0);
      expect(estimate.subtotal[column]).toBe(sum);
      expect(estimate.contingency[column]).toBe(mulDiv(sum, 10, 100));
      expect(estimate.total[column]).toBe(sum + estimate.contingency[column]);
    }
    expect(estimate.total.low).toBeLessThan(estimate.total.expected);
    expect(estimate.total.expected).toBeLessThan(estimate.total.high);
  });

  it("counts the party and the driving the way the rules say", () => {
    expect(estimate.season).toBe("peak");
    expect(estimate.party).toMatchObject({
      people: 6,
      seats: 6,
      lapInfants: 0,
      carSeats: 2,
      rooms: 2,
    });
    // Children of 4 and 2 keep days to 550 miles: 1,250 → 3 days, 250 → 1, 1,000 → 2.
    expect(estimate.route).toMatchObject({
      maxMilesPerDay: 550,
      drivingDays: 6,
      roadNights: 3,
      driveMiles: 2_500,
    });
    expect(estimate.lines.find((l) => l.key === "rental")!.label).toBe("Rental car: Minivan");
  });

  it("explains every line and marks what is known", () => {
    for (const l of estimate.lines) {
      expect(l.formula).not.toBe("");
      expect(l.why).not.toBe("");
      expect(l.fixed).toBe(l.range.low === l.range.high);
    }
    const gas = estimate.lines.find((l) => l.key === "gas")!;
    expect(gas.formula).toContain("÷ 22.0 mpg × $3.10 a gallon");
    // 2,750 miles ÷ 22 × $3.10, then ×0.85 and ×1.25.
    expect(gas.range).toEqual(CostRange.of(32938, 38750, 48438));
  });
});

describe("TripPlan", () => {
  it("never changes in place: an edit returns a new plan with new totals", () => {
    const before = drive(1_000);
    const after = before.reviseLeg(before.legs[0]!.id, { miles: 2_000 });
    expect(line(after, "gas").range.expected).toBe(2 * line(before, "gas").range.expected);
    expect((before.legs[0] as { miles: number }).miles).toBe(1_000);
  });

  it("drives 700 miles a day without little children", () => {
    expect(drive(1_250).estimate().route).toMatchObject({ drivingDays: 2, roadNights: 1 });
    expect(drive(1_250, [5]).estimate().route).toMatchObject({ drivingDays: 3, roadNights: 2 });
  });

  it("puts children under 2 on a lap at a share of the fare", () => {
    let plan = TripPlan.start("t", "Fly", "2027-01-10").bring(2, [1]).addFlight();
    plan = plan.reviseLeg(plan.legs[0]!.id, { fare: 30_000 });
    expect(line(plan, `flight:${plan.legs[0]!.id}`).range.expected).toBe(2 * 30_000 + 3_000);
    plan = plan.reviseLeg(plan.legs[0]!.id, { booked: true });
    expect(line(plan, `flight:${plan.legs[0]!.id}`)).toMatchObject({
      fixed: true,
      range: CostRange.fixed(63_000),
    });
  });

  it("prices defaults by season, and uses a rate typed for a stay as it is", () => {
    const stay = (date: string, nightly: number | null) => {
      const plan = TripPlan.start("t", "Stay", date).addStay("hotel");
      return line(plan.reviseStay(plan.stays[0]!.id, { nightly }), `stay:${plan.stays[0]!.id}`);
    };
    expect(stay("2027-01-10", null).range.expected).toBe(DEFAULT_RATES.hotelNightly);
    expect(stay("2027-07-10", null).range.expected).toBe(
      mulDiv(DEFAULT_RATES.hotelNightly, 125, 100),
    );
    expect(stay("2027-07-10", 9_900).range.expected).toBe(9_900);
  });

  it("picks the car by party size unless one is chosen", () => {
    const car = (people: number) =>
      line(TripPlan.start("t", "Car", "2027-01-10").bring(people, []).rentCar(2), "rental").label;
    expect(car(4)).toBe("Rental car: Midsize");
    expect(car(5)).toBe("Rental car: Full-size");
    expect(car(6)).toBe("Rental car: Minivan");
    const suv = TripPlan.start("t", "Car", "2027-01-10")
      .bring(6, [])
      .rentCar(2)
      .reviseRental({ vehicle: "suv" });
    expect(line(suv, "rental").label).toBe("Rental car: SUV");
  });

  it("refuses what can't be true", () => {
    const plan = TripPlan.start("t", "Trip", "2027-01-10")
      .addStay()
      .addExtra("Repair", 100_000, 500_000);
    expect(() => plan.reviseStay(plan.stays[0]!.id, { nights: -1 })).toThrow();
    expect(() => plan.reviseExtra(plan.extras[0]!.id, { upTo: 50_000 })).toThrow("can't be less");
    expect(() => plan.changeRate("gasLowPercent", 120)).toThrow("Low can't be more than 100%");
    expect(() => plan.changeRate("mpgTenths", 0)).toThrow("can't be zero");
    expect(() => plan.bring(0, [])).toThrow("Someone has to go");
    expect(() => plan.reviseLeg("nope", {})).toThrow();
    expect(() => TripPlan.restore({ ...plan.snapshot(), legs: [{ kind: "boat" }] })).toThrow();
  });

  it("rounds half up, so lines add to the cent", () => {
    expect(mulDiv(1, 50, 100)).toBe(1);
    expect(mulDiv(3, 50, 100)).toBe(2);
    expect(CostRange.around(10, 85, 125)).toEqual(CostRange.of(9, 10, 13));
  });

  it("reads back what it saved, with new default rates filled in", () => {
    const saved = familySummerTrip().snapshot();
    const { gasPrice: _, ...older } = saved.rates;
    expect(TripPlan.restore(saved).estimate().total).toEqual(familySummerTrip().estimate().total);
    expect(TripPlan.restore({ ...saved, rates: older }).rates.gasPrice).toBe(
      DEFAULT_RATES.gasPrice,
    );
  });
});

describe("TripStore", () => {
  afterEach(() => vi.unstubAllGlobals());
  let n = 0;
  const ids = () => `trip-${++n}`;

  it("keeps trips in the browser's storage and nowhere else", () => {
    vi.stubGlobal("fetch", () => {
      throw new Error("A trip tried to reach the network.");
    });
    const storage = new MemoryTripStorage();
    const store = new TripStore(storage, DEFAULT_RATES, ids);
    const id = store.plan("Summer", "2027-06-20")!;
    expect(store.change(id, (trip) => trip.bring(2, [5]).addDrive())).toBe(true);
    const again = new TripStore(storage);
    expect(again.find(id)!.snapshot()).toEqual(store.find(id)!.snapshot());
  });

  it("refuses a bad edit, says why, and changes nothing", () => {
    const store = new TripStore(new MemoryTripStorage(), DEFAULT_RATES, ids);
    const id = store.plan("Summer", "2027-06-20")!;
    const before = store.find(id);
    expect(store.change(id, (trip) => trip.rename(" "))).toBe(false);
    expect(store.snapshot().error).toBe("Enter a name.");
    expect(store.find(id)).toBe(before);
    expect(store.plan("Bad", "June")).toBeNull();
  });

  it("keeps saved entries it can't read instead of deleting them", () => {
    const storage = new MemoryTripStorage([{ version: 99 }]);
    const store = new TripStore(storage, DEFAULT_RATES, ids);
    expect(store.snapshot().unreadable).toBe(1);
    store.plan("Summer", "2027-06-20");
    expect(storage.saved).toHaveLength(2);
    expect(storage.saved).toContainEqual({ version: 99 });
  });

  it("copies a trip without what was spent on the original", () => {
    const store = new TripStore(new MemoryTripStorage(), DEFAULT_RATES, ids);
    const id = store.plan("Summer", "2027-06-20")!;
    store.change(id, (trip) => trip.recordActual("misc", 1_000));
    const copy = store.find(store.duplicate(id)!)!;
    expect(copy.name).toBe("Summer (copy)");
    expect(copy.actuals).toEqual({});
  });
});

describe("adviseSaving", () => {
  const today = new Date(2027, 0, 1);

  it("splits what is left over the paydays before the trip, rounding up", () => {
    // 170 days away, every two weeks: 12 paydays.
    expect(adviseSaving(1_520_888, 20_000, "two-weeks", "2027-06-20", today)).toMatchObject({
      kind: "save",
      paydays: 12,
      remaining: 1_500_888,
      each: 125_074,
    });
  });

  it("asks for it all at once when no payday is left, and stops once covered or gone", () => {
    expect(adviseSaving(10_000, 0, "month", "2027-01-05", today)).toMatchObject({
      paydays: 1,
      each: 10_000,
    });
    expect(adviseSaving(10_000, 10_000, "month", "2027-06-20", today).kind).toBe("covered");
    expect(adviseSaving(10_000, 0, "month", "2027-01-01", today).kind).toBe("departed");
  });
});

describe("privacy", () => {
  it("trip code never imports the API client", () => {
    const root = join(import.meta.dirname, "../src");
    const files = [
      ...readdirSync(join(root, "trip")).map((f) => join(root, "trip", f)),
      ...readdirSync(join(root, "components/trip")).map((f) => join(root, "components/trip", f)),
      join(root, "state/trip-store.ts"),
      join(root, "pages/trips-page.tsx"),
      join(root, "pages/trip-page.tsx"),
    ];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/@\/api|fetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
    }
  });
});
