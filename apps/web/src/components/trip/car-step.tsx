import { Car, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { readName } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VEHICLE_LABELS } from "@/trip/trip-estimate";
import { type RentalCar, type TripPlan, VEHICLE_CLASSES } from "@/trip/trip-plan";
import type { RateKey } from "@/trip/trip-rates";
import {
  Check,
  Choice,
  Field,
  OptionalUsdField,
  TextField,
  type TripEdit,
  UsdField,
  WholeField,
  readUsd,
} from "./trip-fields";

export function CarStep({ trip, edit }: { trip: TripPlan; edit: TripEdit }) {
  return (
    <div className="grid gap-5">
      <Rental trip={trip} edit={edit} />
      <Extras trip={trip} edit={edit} />
    </div>
  );
}

function Rental({ trip, edit }: { trip: TripPlan; edit: TripEdit }) {
  const rental = trip.rental;
  if (!rental) {
    return (
      <section className="grid justify-items-start gap-2">
        <h3 className="text-sm font-medium">Rental car</h3>
        <p className="text-sm text-muted-foreground">
          Gas for your own car is counted from the drives.
        </p>
        <Button variant="outline" onClick={() => edit((t) => t.rentCar())}>
          <Car /> Add a rental car
        </Button>
      </section>
    );
  }
  const change = (changes: Partial<RentalCar>) => edit((t) => t.reviseRental(changes));
  const auto = VEHICLE_LABELS[trip.autoVehicle()];
  const vehicles = [
    ["auto", `Automatic (${auto.toLowerCase()})`],
    ...VEHICLE_CLASSES.map((v) => [v, VEHICLE_LABELS[v]] as const),
  ] as const;
  return (
    <section className="grid gap-2">
      <div className="flex items-center">
        <h3 className="mr-auto text-sm font-medium">Rental car</h3>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Remove the rental car"
          onClick={() => edit((t) => t.dropRental())}
        >
          <Trash2 />
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[5rem_12rem_9rem_12rem]">
        <Field text="Days">
          <WholeField
            label="Rental days"
            value={rental.days}
            max={365}
            onSave={(days) => change({ days })}
          />
        </Field>
        <Field text="Vehicle">
          <Choice
            label="Vehicle class"
            value={rental.vehicle}
            options={vehicles}
            onChange={(vehicle) => change({ vehicle })}
          />
        </Field>
        <Field text="Per day, before taxes">
          <OptionalUsdField
            label="Rental daily rate"
            minor={rental.daily}
            fallback={trip.seasonal(`${trip.vehicle()}Daily` as RateKey)}
            onSave={(daily) => change({ daily })}
          />
        </Field>
        <Field text="Car seats">
          <Choice
            label="Car seats"
            value={rental.carSeats}
            options={[
              ["rent", "Rent with the car"],
              ["bring", "Bring our own"],
            ]}
            onChange={(carSeats) => change({ carSeats })}
          />
        </Field>
      </div>
      <Check
        label="Booked (the price is known)"
        checked={rental.booked}
        onChange={(booked) => change({ booked })}
      />
    </section>
  );
}

function Extras({ trip, edit }: { trip: TripPlan; edit: TripEdit }) {
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-medium">One-off costs</h3>
      <p className="text-sm text-muted-foreground">
        Anything else, like a repair or tickets. Give an “up to” amount when it could cost more.
      </p>
      {trip.extras.map((extra, index) => (
        <div
          key={extra.id}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem_auto]"
        >
          <Field text="Item" className="col-span-3 sm:col-span-1">
            <TextField
              required
              label={`One-off cost ${index + 1} name`}
              text={extra.name}
              onSave={(name) => edit((t) => t.reviseExtra(extra.id, { name }))}
            />
          </Field>
          <Field text="Cost">
            <UsdField
              label={`${extra.name} cost`}
              minor={extra.cost}
              onSave={(cost) => edit((t) => t.reviseExtra(extra.id, { cost }))}
            />
          </Field>
          <Field text="Up to">
            <OptionalUsdField
              label={`${extra.name} up to`}
              minor={extra.upTo}
              fallback={extra.cost}
              onSave={(upTo) => edit((t) => t.reviseExtra(extra.id, { upTo }))}
            />
          </Field>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Delete ${extra.name}`}
            onClick={() => edit((t) => t.removeExtra(extra.id))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <AddExtra onAdd={(name, cost) => edit((t) => t.addExtra(name, cost))} />
    </section>
  );
}

function AddExtra({ onAdd }: { onAdd: (name: string, cost: number) => void }) {
  const [name, setName] = useState("");
  const [cost, setCost] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    try {
      onAdd(readName(name), readUsd(cost.trim() || "0"));
      setName("");
      setCost("");
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Not valid.");
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <Input
        aria-label="New one-off cost name"
        placeholder="New one-off cost"
        autoComplete="off"
        className="min-w-36 flex-1"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <Input
        aria-label="New one-off cost amount"
        placeholder="Cost"
        inputMode="decimal"
        autoComplete="off"
        className="w-28 text-right tabular-nums"
        value={cost}
        onChange={(event) => setCost(event.target.value)}
      />
      <Button type="submit" variant="outline">
        <Plus /> Add
      </Button>
      {problem && (
        <span role="alert" className="w-full text-xs text-destructive">
          {problem}
        </span>
      )}
    </form>
  );
}
