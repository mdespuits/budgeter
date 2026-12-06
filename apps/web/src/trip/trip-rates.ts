/**
 * The default rates for the trip estimator. Edit these to change what a new trip
 * starts with. Each trip keeps its own copy, which can be edited on its
 * Assumptions step, so changing this file never changes a saved trip.
 *
 * Money is whole US cents. Percentages are whole numbers: 125 means ×1.25.
 * Nothing here is looked up online.
 */
export const DEFAULT_RATES = {
  // Driving
  /** Cents per gallon. */
  gasPrice: 310,
  /** Miles per gallon × 10, so 220 is 22.0 mpg. */
  mpgTenths: 220,
  /** The most miles driven in one day before stopping at a hotel. */
  maxMilesPerDay: 700,
  /** The same, when a child under `littleKidUnderAge` is on the trip. */
  maxMilesPerDayLittleKids: 550,
  littleKidUnderAge: 6,

  // Contingency, added to the subtotal in all three columns
  contingencyPercent: 10,

  // Season. Rates marked "× season" are multiplied by these.
  peakPercent: 125,
  shoulderPercent: 110,

  // Flights
  /** Per bag, each way. */
  bagFee: 3500,
  /** Children under this age fly on a lap. */
  lapInfantUnderAge: 2,
  /** What a lap infant pays, as a share of the seat fare. */
  lapInfantFarePercent: 10,

  // Lodging, used when a stay has no nightly rate of its own (× season)
  /** Per room per night. */
  hotelNightly: 14000,
  /** For the whole place per night. */
  airbnbNightly: 17500,
  /** Cleaning and service, once per Airbnb stay. */
  airbnbFee: 15000,
  /** Highway hotels on driving days, per room per night. */
  roadHotelNightly: 10500,
  /** Children under `lapInfantUnderAge` don't need a bed. */
  peoplePerRoom: 4,

  // Rental car, per day before taxes (× season)
  compactDaily: 5000,
  midsizeDaily: 6000,
  fullsizeDaily: 7000,
  suvDaily: 8500,
  minivanDaily: 8500,
  /** Rental taxes and airport fees. */
  rentalTaxPercent: 20,
  /** Local driving with the rental, for gas. */
  rentalMilesPerDay: 50,
  /** At this many travelers "Automatic" picks a minivan. */
  minivanFrom: 6,
  /** Children under this age need a car seat or booster. */
  carSeatUnderAge: 8,
  /** Renting a car seat, per seat per day. */
  carSeatDaily: 1300,
  /** Most rental companies stop charging for a seat after this much. */
  carSeatMaxPerRental: 7000,

  // Food, per person per day. Children under `childFoodUnderAge` eat `childFoodPercent`.
  /** Days at a stay with a kitchen (Airbnb or family). */
  foodKitchen: 1500,
  /** Days at a hotel. */
  foodEatingOut: 3500,
  /** Driving and flying days. */
  foodTravel: 4000,
  childFoodUnderAge: 12,
  childFoodPercent: 50,

  /** Snacks, tips, parking, laundry: per person per trip day. */
  miscPerPersonDay: 500,

  // How far below and above the expected amount Low and High go, for items not booked.
  flightLowPercent: 90,
  flightHighPercent: 125,
  lodgingLowPercent: 85,
  lodgingHighPercent: 125,
  roadHotelLowPercent: 85,
  roadHotelHighPercent: 130,
  rentalLowPercent: 90,
  rentalHighPercent: 120,
  gasLowPercent: 85,
  gasHighPercent: 125,
  foodLowPercent: 80,
  foodHighPercent: 130,
  miscLowPercent: 50,
  miscHighPercent: 150,
} as const;

export type RateKey = keyof typeof DEFAULT_RATES;
export type TripRates = Record<RateKey, number>;

/** Months, 1–12, used when a trip's season is "Automatic". */
export const PEAK_MONTHS = [6, 7, 8, 12];
export const SHOULDER_MONTHS = [3, 4, 5, 9, 10];
