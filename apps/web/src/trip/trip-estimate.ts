import { Money } from "@budget/core";
import { CostRange, mulDiv } from "./cost-range";
import type {
  DriveLeg,
  FlightLeg,
  LodgingType,
  Season,
  Stay,
  TripPlan,
  VehicleClass,
} from "./trip-plan";
import type { RateKey, TripRates } from "./trip-rates";

export const COST_GROUPS = [
  "Getting there",
  "Lodging",
  "Car",
  "Food and extras",
  "One-off costs",
] as const;
export type CostGroup = (typeof COST_GROUPS)[number];

export interface CostLine {
  /** Stays the same while the trip is edited, so actual spending can be kept against it. */
  key: string;
  group: CostGroup;
  label: string;
  range: CostRange;
  /** A known cost (booked, or set by someone else) rather than an estimate. */
  fixed: boolean;
  /** How Expected was worked out, with the numbers used. */
  formula: string;
  /** The assumption behind it, and where Low and High come from. */
  why: string;
}

export const SEASON_LABELS: Record<Season, string> = {
  off: "Off-season",
  shoulder: "Shoulder",
  peak: "Peak",
};
export const LODGING_LABELS: Record<LodgingType, string> = {
  hotel: "Hotel",
  airbnb: "Airbnb",
  family: "Free with family",
};
export const VEHICLE_LABELS: Record<VehicleClass, string> = {
  compact: "Compact",
  midsize: "Midsize",
  fullsize: "Full-size",
  suv: "SUV",
  minivan: "Minivan",
};

const usd = (minor: number) => Money.of(minor, "USD").format();
const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const tenths = (n: number) => (n / 10).toFixed(1);

/** Who is going, counted the ways the costs need. */
export class Party {
  readonly people: number;
  readonly lapInfants: number;
  readonly seats: number;
  readonly carSeats: number;
  readonly rooms: number;
  /** People eating, × 100: children eat a share of an adult's food. */
  readonly eaters: number;
  readonly hasLittleKids: boolean;

  constructor(
    readonly adults: number,
    readonly childAges: readonly number[],
    rates: TripRates,
  ) {
    const under = (age: number) => childAges.filter((child) => child < age).length;
    this.people = adults + childAges.length;
    this.lapInfants = under(rates.lapInfantUnderAge);
    this.seats = this.people - this.lapInfants;
    this.carSeats = under(rates.carSeatUnderAge);
    this.rooms = Math.ceil(this.seats / rates.peoplePerRoom);
    this.hasLittleKids = under(rates.littleKidUnderAge) > 0;
    this.eaters =
      adults * 100 +
      childAges
        .map((age) =>
          age < rates.lapInfantUnderAge
            ? 0
            : age < rates.childFoodUnderAge
              ? rates.childFoodPercent
              : 100,
        )
        .reduce((sum, share) => sum + share, 0);
  }

  describe(): string {
    const kids = this.childAges.length
      ? `, ${count(this.childAges.length, "child", "children")} (ages ${this.childAges.join(", ")})`
      : "";
    return count(this.adults, "adult") + kids;
  }
}

/** The driving, worked out leg by leg. */
export class Route {
  readonly maxMilesPerDay: number;
  readonly drives: { leg: DriveLeg; days: number; nights: number }[];
  readonly driveMiles: number;
  readonly drivingDays: number;
  readonly roadNights: number;
  readonly flyingDays: number;

  constructor(plan: TripPlan, party: Party) {
    const { rates } = plan;
    this.maxMilesPerDay = party.hasLittleKids
      ? rates.maxMilesPerDayLittleKids
      : rates.maxMilesPerDay;
    this.drives = plan.legs
      .filter((leg): leg is DriveLeg => leg.kind === "drive")
      .map((leg) => {
        const days = Math.ceil(leg.miles / this.maxMilesPerDay);
        return { leg, days, nights: Math.max(days - 1, 0) };
      });
    const sum = (pick: (drive: (typeof this.drives)[number]) => number) =>
      this.drives.reduce((total, drive) => total + pick(drive), 0);
    this.driveMiles = sum((drive) => drive.leg.miles);
    this.drivingDays = sum((drive) => drive.days);
    this.roadNights = sum((drive) => drive.nights);
    this.flyingDays = plan.legs
      .filter((leg): leg is FlightLeg => leg.kind === "flight")
      .reduce((total, leg) => total + (leg.roundTrip ? 2 : 1), 0);
  }
}

/** The whole estimate: each line, then subtotal, contingency and total in all three columns. */
export class TripEstimate {
  readonly subtotal: CostRange;
  readonly contingency: CostRange;
  readonly total: CostRange;

  constructor(
    readonly lines: readonly CostLine[],
    readonly contingencyPercent: number,
    readonly party: Party,
    readonly route: Route,
    readonly season: Season,
    readonly tripDays: number,
  ) {
    this.subtotal = lines.reduce((sum, line) => sum.plus(line.range), CostRange.ZERO);
    this.contingency = this.subtotal.percent(contingencyPercent);
    this.total = this.subtotal.plus(this.contingency);
  }

  get subtotalFormula(): string {
    return `The sum of the ${count(this.lines.length, "line")} above, column by column.`;
  }

  get contingencyFormula(): string {
    return `${this.contingencyPercent}% of the subtotal, in each column, rounded to the cent.`;
  }

  get totalFormula(): string {
    return "Subtotal + contingency.";
  }

  /** Spent so far on the lines that have an actual, beside what was expected for those lines. */
  actuals(spent: Readonly<Record<string, number>>): {
    lines: number;
    expected: number;
    actual: number;
  } {
    const logged = this.lines.filter((line) => line.key in spent);
    return {
      lines: logged.length,
      expected: logged.reduce((sum, line) => sum + line.range.expected, 0),
      actual: logged.reduce((sum, line) => sum + spent[line.key]!, 0),
    };
  }
}

/** Turns a plan into cost lines. Pure: the same plan always gives the same estimate. */
export class TripEstimator {
  private readonly rates: TripRates;
  private readonly party: Party;
  private readonly route: Route;
  private readonly season: Season;
  private readonly seasonPercent: number;

  constructor(private readonly plan: TripPlan) {
    this.rates = plan.rates;
    this.party = new Party(plan.travelers.adults, plan.travelers.childAges, this.rates);
    this.route = new Route(plan, this.party);
    this.season = plan.season();
    this.seasonPercent = plan.seasonPercent();
  }

  static estimate(plan: TripPlan): TripEstimate {
    return new TripEstimator(plan).build();
  }

  private build(): TripEstimate {
    const lines = [
      ...this.flights(),
      ...this.plan.stays.map((stay) => this.stay(stay)),
      ...this.roadHotels(),
      ...this.rental(),
      ...this.carSeats(),
      ...this.gas(),
      ...this.food(),
      ...this.misc(),
      ...this.extras(),
    ];
    return new TripEstimate(
      lines,
      this.rates.contingencyPercent,
      this.party,
      this.route,
      this.season,
      this.tripDays(),
    );
  }

  private flights(): CostLine[] {
    const { rates, party } = this;
    return this.plan.legs
      .filter((leg): leg is FlightLeg => leg.kind === "flight")
      .flatMap((leg) => {
        const ways = leg.roundTrip ? 2 : 1;
        const name = `${place(leg.from)} → ${place(leg.to)}${leg.roundTrip ? " and back" : ""}`;
        const infantFare = mulDiv(leg.fare, rates.lapInfantFarePercent, 100);
        const expected = party.seats * leg.fare + party.lapInfants * infantFare;
        const infants = party.lapInfants
          ? ` + ${count(party.lapInfants, "lap infant")} × ${usd(infantFare)} (${rates.lapInfantFarePercent}% of the fare)`
          : "";
        const fare: CostLine = {
          key: `flight:${leg.id}`,
          group: "Getting there",
          label: `Flight ${name}`,
          ...this.estimateOrBooked(expected, leg.booked, "flight", "the fare you entered"),
          formula: `${count(party.seats, "seat")} × ${usd(leg.fare)}${leg.roundTrip ? " round-trip" : ""} fare${infants}`,
        };
        if (leg.fare === 0) fare.why = "Enter the fare per seat to price this flight.";
        if (leg.bags === 0) return [fare];
        const bags: CostLine = {
          key: `bags:${leg.id}`,
          group: "Getting there",
          label: `Checked bags ${name}`,
          range: CostRange.fixed(leg.bags * rates.bagFee * ways),
          fixed: true,
          formula: `${count(leg.bags, "bag")} × ${usd(rates.bagFee)}${leg.roundTrip ? " × 2 ways" : ""}`,
          why: "The airline's published fee, so it isn't given a range.",
        };
        return [fare, bags];
      });
  }

  private stay(stay: Stay): CostLine {
    const base = {
      key: `stay:${stay.id}`,
      group: "Lodging" as const,
      label: `${LODGING_LABELS[stay.type]}, ${place(stay.place)}`,
    };
    if (stay.type === "family") {
      return {
        ...base,
        range: CostRange.fixed(0),
        fixed: true,
        formula: `${count(stay.nights, "night")} × $0`,
        why: "Staying free with family. Food there is counted as kitchen days.",
      };
    }
    const rateKey = stay.type === "hotel" ? "hotelNightly" : "airbnbNightly";
    const nightly = stay.nightly ?? this.plan.seasonal(rateKey);
    const source =
      stay.nightly === null ? this.defaultRate(rateKey) : "the nightly rate you entered";
    if (stay.type === "hotel") {
      const rooms = this.party.rooms;
      const range = this.estimateOrBooked(
        stay.nights * rooms * nightly,
        stay.booked,
        "lodging",
        source,
      );
      return {
        ...base,
        ...range,
        formula: `${count(stay.nights, "night")} × ${count(rooms, "room")} × ${usd(nightly)}`,
        why: `${range.why} ${this.roomsWhy()}`,
      };
    }
    const fee = this.rates.airbnbFee;
    return {
      ...base,
      ...this.estimateOrBooked(stay.nights * nightly + fee, stay.booked, "lodging", source),
      formula: `${count(stay.nights, "night")} × ${usd(nightly)} + ${usd(fee)} cleaning and service`,
    };
  }

  private roadHotels(): CostLine[] {
    const { route, party } = this;
    if (route.roadNights === 0) return [];
    const nightly = this.plan.seasonal("roadHotelNightly");
    const days = route.drives
      .filter((drive) => drive.days > 0)
      .map(
        (drive) =>
          `${place(drive.leg.from)} → ${place(drive.leg.to)} ${count(drive.leg.miles, "mile")} = ${count(drive.days, "day")}`,
      )
      .join("; ");
    const limit = party.hasLittleKids
      ? `${route.maxMilesPerDay} miles a day, the lower limit with children under ${this.rates.littleKidUnderAge}`
      : `${route.maxMilesPerDay} miles a day`;
    return [
      {
        key: "road-hotels",
        group: "Lodging",
        label: "Hotels on driving days",
        range: CostRange.around(
          route.roadNights * party.rooms * nightly,
          this.rates.roadHotelLowPercent,
          this.rates.roadHotelHighPercent,
        ),
        fixed: false,
        formula: `${count(route.roadNights, "night")} × ${count(party.rooms, "room")} × ${usd(nightly)}`,
        why: `Each drive takes its miles ÷ ${limit}, rounded up, with one night fewer than its driving days (${days}). Rate: ${this.defaultRate("roadHotelNightly")}. ${this.roomsWhy()} ${this.rangeWhy("roadHotel")}`,
      },
    ];
  }

  private rental(): CostLine[] {
    const rental = this.plan.rental;
    if (!rental || rental.days === 0) return [];
    const vehicle = this.plan.vehicle();
    const rateKey = `${vehicle}Daily` as RateKey;
    const daily = rental.daily ?? this.plan.seasonal(rateKey);
    const tax = this.rates.rentalTaxPercent;
    const chosen =
      rental.vehicle === "auto"
        ? `${VEHICLE_LABELS[vehicle]} chosen for ${count(this.party.people, "traveler")}.`
        : `${VEHICLE_LABELS[vehicle]}, as chosen.`;
    const range = this.estimateOrBooked(
      mulDiv(rental.days * daily, 100 + tax, 100),
      rental.booked,
      "rental",
      rental.daily === null ? this.defaultRate(rateKey) : "the daily rate you entered",
    );
    return [
      {
        key: "rental",
        group: "Car",
        label: `Rental car: ${VEHICLE_LABELS[vehicle]}`,
        ...range,
        formula: `${count(rental.days, "day")} × ${usd(daily)} × ${100 + tax}% with taxes and fees`,
        why: `${chosen} ${range.why}`,
      },
    ];
  }

  private carSeats(): CostLine[] {
    const rental = this.plan.rental;
    const seats = this.party.carSeats;
    if (!rental || rental.days === 0 || seats === 0) return [];
    const base = { key: "car-seats", group: "Car" as const, label: "Car seats", fixed: true };
    const who = `${count(seats, "child", "children")} under ${this.rates.carSeatUnderAge} need a car seat or booster.`;
    if (rental.carSeats === "bring") {
      return [
        {
          ...base,
          range: CostRange.fixed(0),
          formula: `${count(seats, "seat")} × $0`,
          why: `${who} You're bringing your own; most airlines check them free.`,
        },
      ];
    }
    const { carSeatDaily, carSeatMaxPerRental } = this.rates;
    const each = Math.min(carSeatDaily * rental.days, carSeatMaxPerRental);
    return [
      {
        ...base,
        range: CostRange.fixed(seats * each),
        formula: `${count(seats, "seat")} × the lesser of ${count(rental.days, "day")} × ${usd(carSeatDaily)} and ${usd(carSeatMaxPerRental)}`,
        why: `${who} Rented with the car at its posted fee.`,
      },
    ];
  }

  private gas(): CostLine[] {
    const { rates, route } = this;
    const rentalMiles = (this.plan.rental?.days ?? 0) * rates.rentalMilesPerDay;
    const miles = route.driveMiles + rentalMiles;
    if (miles === 0) return [];
    const around = rentalMiles
      ? `(${count(route.driveMiles, "mile")} driving + ${count(rentalMiles, "mile")} around town in the rental)`
      : count(miles, "mile");
    return [
      {
        key: "gas",
        group: "Car",
        label: "Gas",
        range: CostRange.around(
          mulDiv(miles * 10, rates.gasPrice, rates.mpgTenths),
          rates.gasLowPercent,
          rates.gasHighPercent,
        ),
        fixed: false,
        formula: `${around} ÷ ${tenths(rates.mpgTenths)} mpg × ${usd(rates.gasPrice)} a gallon`,
        why: `Around-town miles are ${rates.rentalMilesPerDay} a rental day. ${this.rangeWhy("gas")}`,
      },
    ];
  }

  private food(): CostLine[] {
    const { rates, route, party } = this;
    const kitchen = this.nightsAt(["airbnb", "family"]);
    const out = this.nightsAt(["hotel"]);
    const travel = route.drivingDays + route.flyingDays;
    const perPerson =
      kitchen * rates.foodKitchen + out * rates.foodEatingOut + travel * rates.foodTravel;
    if (perPerson === 0 || party.eaters === 0) return [];
    const parts = [
      kitchen && `${count(kitchen, "kitchen day")} × ${usd(rates.foodKitchen)}`,
      out && `${count(out, "hotel day")} × ${usd(rates.foodEatingOut)}`,
      travel && `${count(travel, "travel day")} × ${usd(rates.foodTravel)}`,
    ].filter(Boolean);
    return [
      {
        key: "food",
        group: "Food and extras",
        label: "Food",
        range: CostRange.around(
          mulDiv(party.eaters, perPerson, 100),
          rates.foodLowPercent,
          rates.foodHighPercent,
        ),
        fixed: false,
        formula: `${eaters(party.eaters)} × (${parts.join(" + ")})`,
        why: `A day for each night at a stay, each driving day and each flight. Children under ${rates.childFoodUnderAge} eat ${rates.childFoodPercent}%, under ${rates.lapInfantUnderAge} nothing. ${this.rangeWhy("food")}`,
      },
    ];
  }

  private misc(): CostLine[] {
    const days = this.tripDays();
    const { people } = this.party;
    if (days === 0) return [];
    return [
      {
        key: "misc",
        group: "Food and extras",
        label: "Snacks, tips, parking, laundry",
        range: CostRange.around(
          people * days * this.rates.miscPerPersonDay,
          this.rates.miscLowPercent,
          this.rates.miscHighPercent,
        ),
        fixed: false,
        formula: `${count(people, "person", "people")} × ${count(days, "day")} × ${usd(this.rates.miscPerPersonDay)}`,
        why: `A trip of ${count(days, "day")}: every night away, plus the day you come home. ${this.rangeWhy("misc")}`,
      },
    ];
  }

  private extras(): CostLine[] {
    return this.plan.extras.map((extra) => ({
      key: `extra:${extra.id}`,
      group: "One-off costs",
      label: extra.name,
      range: CostRange.of(extra.cost, extra.cost, extra.upTo ?? extra.cost),
      fixed: extra.upTo === null || extra.upTo === extra.cost,
      formula:
        extra.upTo === null ? usd(extra.cost) : `${usd(extra.cost)}, up to ${usd(extra.upTo)}`,
      why:
        extra.upTo === null
          ? "The amount you entered."
          : "Low and Expected are the amount you entered; High is the most it can come to.",
    }));
  }

  /** Every night away, plus the day of coming home. */
  private tripDays(): number {
    const nights =
      this.plan.stays.reduce((sum, stay) => sum + stay.nights, 0) + this.route.roadNights;
    return nights > 0 || this.plan.legs.length > 0 ? nights + 1 : 0;
  }

  private nightsAt(types: LodgingType[]): number {
    return this.plan.stays
      .filter((stay) => types.includes(stay.type))
      .reduce((sum, stay) => sum + stay.nights, 0);
  }

  private defaultRate(key: RateKey): string {
    const season =
      this.seasonPercent === 100
        ? ""
        : ` × ${this.seasonPercent}% ${SEASON_LABELS[this.season].toLowerCase()} season`;
    return `the default ${usd(this.rates[key])}${season}`;
  }

  private roomsWhy(): string {
    return `${count(this.party.rooms, "room")} for ${count(this.party.seats, "person", "people")} needing a bed, ${this.rates.peoplePerRoom} to a room.`;
  }

  private rangeWhy(kind: "roadHotel" | "gas" | "food" | "misc"): string {
    return `Low ${this.rates[`${kind}LowPercent`]}%, high ${this.rates[`${kind}HighPercent`]}%.`;
  }

  private estimateOrBooked(
    expected: number,
    booked: boolean,
    kind: "flight" | "lodging" | "rental",
    source: string,
  ): Pick<CostLine, "range" | "fixed" | "why"> {
    if (booked)
      return {
        range: CostRange.fixed(expected),
        fixed: true,
        why: "Booked, so the price is known.",
      };
    const low = this.rates[`${kind}LowPercent`];
    const high = this.rates[`${kind}HighPercent`];
    return {
      range: CostRange.around(expected, low, high),
      fixed: false,
      why: `Not booked: ${source}. Low ${low}%, high ${high}%.`,
    };
  }
}

function place(name: string): string {
  return name.trim() || "?";
}

function eaters(hundredths: number): string {
  const people = hundredths % 100 === 0 ? String(hundredths / 100) : (hundredths / 100).toFixed(1);
  return `${people} ${hundredths === 100 ? "person" : "people"} eating`;
}
