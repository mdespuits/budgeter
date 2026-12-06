import { Plus, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SEASON_LABELS, type TripEstimate } from "@/trip/trip-estimate";
import { SEASONS, type TripPlan } from "@/trip/trip-plan";
import { Choice, Field, type TripEdit, WholeField, readWhole } from "./trip-fields";

export function TravelersStep({
  trip,
  estimate,
  edit,
}: {
  trip: TripPlan;
  estimate: TripEstimate;
  edit: TripEdit;
}) {
  const { adults, childAges } = trip.travelers;
  const { party, route } = estimate;
  const seasons = [
    ["auto", `Automatic (${SEASON_LABELS[trip.season()].toLowerCase()})`],
    ...SEASONS.map((season) => [season, SEASON_LABELS[season]] as const),
  ] as const;

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[10rem_14rem]">
        <Field text="Leaving on">
          <Input
            type="date"
            aria-label="Leaving on"
            value={trip.startDate}
            onChange={(event) => event.target.value && edit((t) => t.departOn(event.target.value))}
          />
        </Field>
        <Field text="Prices for">
          <Choice
            label="Season"
            value={trip.chosenSeason}
            options={seasons}
            onChange={(season) => edit((t) => t.priceAs(season))}
          />
        </Field>
      </div>
      <p className="text-sm text-muted-foreground">
        Summer and December are peak; spring and fall are shoulder. The season raises the default
        rates for lodging and cars, not the fares or rates you type in.
      </p>
      <div className="grid grid-cols-[8rem] gap-3">
        <Field text="Adults">
          <WholeField
            label="Adults"
            value={adults}
            max={20}
            onSave={(n) => edit((t) => t.bring(n, [...childAges]))}
          />
        </Field>
      </div>
      <Field text="Children, by age (ages decide seats, car seats and food)">
        <div className="flex flex-wrap items-center gap-2">
          {childAges.map((age, index) => (
            <span key={index} className="flex items-center gap-1">
              <span className="w-16">
                <WholeField
                  label={`Child ${index + 1} age`}
                  value={age}
                  max={17}
                  onSave={(next) =>
                    edit((t) =>
                      t.bring(
                        adults,
                        childAges.map((a, i) => (i === index ? next : a)),
                      ),
                    )
                  }
                />
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove child ${index + 1}`}
                onClick={() =>
                  edit((t) =>
                    t.bring(
                      adults,
                      childAges.filter((_, i) => i !== index),
                    ),
                  )
                }
              >
                <X />
              </Button>
            </span>
          ))}
          <AddChild onAdd={(age) => edit((t) => t.bring(adults, [...childAges, age]))} />
        </div>
      </Field>
      <ul className="grid gap-1 text-sm text-muted-foreground">
        <li>
          {party.describe()}: {party.seats} {party.seats === 1 ? "seat" : "seats"} on flights
          {party.lapInfants > 0 && `, ${party.lapInfants} on a lap`}.
        </li>
        <li>
          {party.rooms} hotel {party.rooms === 1 ? "room" : "rooms"}; {party.carSeats} car{" "}
          {party.carSeats === 1 ? "seat" : "seats"}; driving up to {route.maxMilesPerDay} miles a
          day.
        </li>
      </ul>
    </div>
  );
}

function AddChild({ onAdd }: { onAdd: (age: number) => void }) {
  const [age, setAge] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    try {
      onAdd(readWhole(age, 17));
      setAge("");
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Not valid.");
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <Input
        aria-label="New child's age"
        placeholder="Age"
        inputMode="numeric"
        autoComplete="off"
        className="w-16 text-right"
        value={age}
        onChange={(event) => setAge(event.target.value)}
      />
      <Button type="submit" variant="outline">
        <Plus /> Add child
      </Button>
      {problem && (
        <span role="alert" className="w-full text-xs text-destructive">
          {problem}
        </span>
      )}
    </form>
  );
}
