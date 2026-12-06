import { Money } from "@budget/core";
import { RotateCcw } from "lucide-react";
import { Confirm } from "@/components/confirm";
import { EditableText } from "@/components/editable-text";
import { Button } from "@/components/ui/button";
import type { TripPlan } from "@/trip/trip-plan";
import { DEFAULT_RATES, type RateKey } from "@/trip/trip-rates";
import { Field, type TripEdit, readTenths, readUsd, readWhole } from "./trip-fields";

type Unit = "usd" | "percent" | "whole" | "mpg";

const SECTIONS: [string, [RateKey, string, Unit][]][] = [
  [
    "Driving",
    [
      ["gasPrice", "Gas, per gallon", "usd"],
      ["mpgTenths", "Miles per gallon", "mpg"],
      ["maxMilesPerDay", "Most miles in a day", "whole"],
      ["maxMilesPerDayLittleKids", "…with little children", "whole"],
      ["littleKidUnderAge", "Little children are under", "whole"],
      ["rentalMilesPerDay", "Rental miles a day around town", "whole"],
    ],
  ],
  [
    "Totals and season",
    [
      ["contingencyPercent", "Contingency", "percent"],
      ["peakPercent", "Peak season defaults", "percent"],
      ["shoulderPercent", "Shoulder season defaults", "percent"],
    ],
  ],
  [
    "Flights",
    [
      ["bagFee", "Checked bag, each way", "usd"],
      ["lapInfantUnderAge", "Lap infants are under", "whole"],
      ["lapInfantFarePercent", "Lap infant pays", "percent"],
    ],
  ],
  [
    "Lodging",
    [
      ["hotelNightly", "Hotel, per room", "usd"],
      ["airbnbNightly", "Airbnb, per night", "usd"],
      ["airbnbFee", "Airbnb cleaning and service", "usd"],
      ["roadHotelNightly", "Highway hotel, per room", "usd"],
      ["peoplePerRoom", "People to a hotel room", "whole"],
    ],
  ],
  [
    "Rental car",
    [
      ["compactDaily", "Compact, per day", "usd"],
      ["midsizeDaily", "Midsize, per day", "usd"],
      ["fullsizeDaily", "Full-size, per day", "usd"],
      ["suvDaily", "SUV, per day", "usd"],
      ["minivanDaily", "Minivan, per day", "usd"],
      ["rentalTaxPercent", "Taxes and fees", "percent"],
      ["minivanFrom", "Minivan from (travelers)", "whole"],
      ["carSeatUnderAge", "Car seats for children under", "whole"],
      ["carSeatDaily", "Car seat, per day", "usd"],
      ["carSeatMaxPerRental", "Car seat, most per rental", "usd"],
    ],
  ],
  [
    "Food and extras, per person per day",
    [
      ["foodKitchen", "Food with a kitchen", "usd"],
      ["foodEatingOut", "Food at a hotel", "usd"],
      ["foodTravel", "Food on travel days", "usd"],
      ["childFoodUnderAge", "Children eat less under", "whole"],
      ["childFoodPercent", "…and eat", "percent"],
      ["miscPerPersonDay", "Snacks, tips, parking", "usd"],
    ],
  ],
];

const RANGES: [string, string][] = [
  ["flight", "Flights not booked"],
  ["lodging", "Stays not booked"],
  ["roadHotel", "Hotels on driving days"],
  ["rental", "Rental not booked"],
  ["gas", "Gas"],
  ["food", "Food"],
  ["misc", "Snacks, tips, parking"],
];

export function AssumptionsStep({ trip, edit }: { trip: TripPlan; edit: TripEdit }) {
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted-foreground">
          This trip's own copy of the rates. New trips start from <code>trip-rates.ts</code>.
        </p>
        <Confirm
          title="Use the default rates?"
          text="Every rate below goes back to the defaults file. Fares, miles and nightly rates you typed on other steps stay."
          action="Use defaults"
          onConfirm={() => edit((t) => t.resetRates())}
        >
          <Button variant="outline" size="sm">
            <RotateCcw /> Use defaults
          </Button>
        </Confirm>
      </div>
      {SECTIONS.map(([title, rates]) => (
        <section key={title} className="grid gap-2">
          <h3 className="text-sm font-medium">{title}</h3>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
            {rates.map(([key, label, unit]) => (
              <Rate key={key} rate={key} label={label} unit={unit} trip={trip} edit={edit} />
            ))}
          </div>
        </section>
      ))}
      <section className="grid gap-2">
        <h3 className="text-sm font-medium">Low and High, as a percentage of Expected</h3>
        <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] items-center gap-2 text-sm">
          <span />
          <span className="text-xs text-muted-foreground">Low</span>
          <span className="text-xs text-muted-foreground">High</span>
          {RANGES.map(([kind, label]) => (
            <RangeRow key={kind} kind={kind} label={label} trip={trip} edit={edit} />
          ))}
        </div>
      </section>
    </div>
  );
}

function Rate({
  rate,
  label,
  unit,
  trip,
  edit,
}: {
  rate: RateKey;
  label: string;
  unit: Unit;
  trip: TripPlan;
  edit: TripEdit;
}) {
  const value = trip.rates[rate];
  const changed = value !== DEFAULT_RATES[rate];
  return (
    <Field text={unit === "percent" ? `${label}, %` : label}>
      <RateInput rate={rate} label={label} unit={unit} value={value} edit={edit} />
      {changed && (
        <span className="text-xs text-muted-foreground">
          Default {show(DEFAULT_RATES[rate], unit)}
        </span>
      )}
    </Field>
  );
}

function RangeRow({
  kind,
  label,
  trip,
  edit,
}: {
  kind: string;
  label: string;
  trip: TripPlan;
  edit: TripEdit;
}) {
  const low = `${kind}LowPercent` as RateKey;
  const high = `${kind}HighPercent` as RateKey;
  return (
    <>
      <span>{label}</span>
      <RateInput
        rate={low}
        label={`${label}, low`}
        unit="percent"
        value={trip.rates[low]}
        edit={edit}
      />
      <RateInput
        rate={high}
        label={`${label}, high`}
        unit="percent"
        value={trip.rates[high]}
        edit={edit}
      />
    </>
  );
}

function RateInput({
  rate,
  label,
  unit,
  value,
  edit,
}: {
  rate: RateKey;
  label: string;
  unit: Unit;
  value: number;
  edit: TripEdit;
}) {
  return (
    <EditableText
      numeric
      label={label}
      prefix={unit === "usd" ? "US$" : undefined}
      text={show(value, unit, false)}
      parse={(typed) => read(typed.replace(/%$/, ""), unit)}
      onSave={(next) => edit((t) => t.changeRate(rate, next))}
    />
  );
}

function read(typed: string, unit: Unit): number {
  if (unit === "usd") return readUsd(typed);
  if (unit === "mpg") return readTenths(typed);
  return readWhole(typed, unit === "percent" ? 1_000 : 100_000);
}

function show(value: number, unit: Unit, withUnit = true): string {
  if (unit === "usd")
    return withUnit ? Money.of(value, "USD").format() : Money.of(value, "USD").formatPlain();
  if (unit === "mpg") return (value / 10).toFixed(1);
  if (unit === "percent") return withUnit ? `${value}%` : String(value);
  return value.toLocaleString("en-US");
}
