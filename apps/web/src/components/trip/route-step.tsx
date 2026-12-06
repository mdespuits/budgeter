import { Car, Plane } from "lucide-react";
import { LineActions } from "@/components/line-actions";
import { Button } from "@/components/ui/button";
import type { TripEstimate } from "@/trip/trip-estimate";
import type { DriveLeg, FlightLeg, TripPlan } from "@/trip/trip-plan";
import { Check, Field, TextField, type TripEdit, UsdField, WholeField } from "./trip-fields";

export function RouteStep({
  trip,
  estimate,
  edit,
}: {
  trip: TripPlan;
  estimate: TripEstimate;
  edit: TripEdit;
}) {
  const days = new Map(estimate.route.drives.map((drive) => [drive.leg.id, drive.days]));
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Each leg in the order you travel it. Type miles from a map: nothing is looked up online.
      </p>
      {trip.legs.map((leg, index) => (
        <div key={leg.id} className="grid gap-2 rounded-lg border p-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            {leg.kind === "flight" ? <Plane className="size-4" /> : <Car className="size-4" />}
            <span className="mr-auto">
              {index + 1}. {leg.kind === "flight" ? "Flight" : "Drive"}
            </span>
            <LineActions
              name={`leg ${index + 1}`}
              position={index}
              count={trip.legs.length}
              onMove={(to) => edit((t) => t.moveLeg(leg.id, to < index ? -1 : 1))}
              onRemove={() => edit((t) => t.removeLeg(leg.id))}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Field text="From">
              <TextField
                label={`Leg ${index + 1} from`}
                text={leg.from}
                onSave={(from) => edit((t) => t.reviseLeg(leg.id, { from }))}
              />
            </Field>
            <Field text="To">
              <TextField
                label={`Leg ${index + 1} to`}
                text={leg.to}
                onSave={(to) => edit((t) => t.reviseLeg(leg.id, { to }))}
              />
            </Field>
            {leg.kind === "flight" ? (
              <FlightFields leg={leg} index={index} edit={edit} />
            ) : (
              <DriveFields leg={leg} index={index} days={days.get(leg.id) ?? 0} edit={edit} />
            )}
          </div>
        </div>
      ))}
      {trip.legs.length === 0 && <p className="text-sm">No legs yet.</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => edit((t) => t.addFlight())}>
          <Plane /> Add a flight
        </Button>
        <Button variant="outline" onClick={() => edit((t) => t.addDrive())}>
          <Car /> Add a drive
        </Button>
      </div>
    </div>
  );
}

function FlightFields({ leg, index, edit }: { leg: FlightLeg; index: number; edit: TripEdit }) {
  const change = (changes: Partial<Omit<FlightLeg, "id" | "kind">>) =>
    edit((t) => t.reviseLeg(leg.id, changes));
  return (
    <>
      <Field text={leg.roundTrip ? "Round-trip fare per seat" : "Fare per seat"}>
        <UsdField
          label={`Leg ${index + 1} fare per seat`}
          minor={leg.fare}
          onSave={(fare) => change({ fare })}
        />
      </Field>
      <Field text={leg.roundTrip ? "Checked bags each way" : "Checked bags"}>
        <WholeField
          label={`Leg ${index + 1} checked bags`}
          value={leg.bags}
          max={50}
          onSave={(bags) => change({ bags })}
        />
      </Field>
      <div className="col-span-2 flex flex-wrap gap-x-5 sm:col-span-4">
        <Check
          label="Round trip"
          checked={leg.roundTrip}
          onChange={(roundTrip) => change({ roundTrip })}
        />
        <Check
          label="Booked (the fare is known)"
          checked={leg.booked}
          onChange={(booked) => change({ booked })}
        />
      </div>
    </>
  );
}

function DriveFields({
  leg,
  index,
  days,
  edit,
}: {
  leg: DriveLeg;
  index: number;
  days: number;
  edit: TripEdit;
}) {
  return (
    <>
      <Field text="Miles">
        <WholeField
          label={`Leg ${index + 1} miles`}
          value={leg.miles}
          max={10_000}
          onSave={(miles) => edit((t) => t.reviseLeg(leg.id, { miles }))}
        />
      </Field>
      <Field text="Driving days">
        <span className="flex h-9 items-center text-sm">
          {days} {days === 1 ? "day" : "days"}
          {days > 1 && `, ${days - 1} hotel ${days === 2 ? "night" : "nights"}`}
        </span>
      </Field>
    </>
  );
}
