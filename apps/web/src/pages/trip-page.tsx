import { ArrowLeft, ArrowRight, Copy, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Confirm } from "@/components/confirm";
import { ErrorBanner } from "@/components/error-banner";
import { Amount } from "@/components/fields";
import { AssumptionsStep } from "@/components/trip/assumptions-step";
import { CarStep } from "@/components/trip/car-step";
import { EstimateCard } from "@/components/trip/estimate-card";
import { RouteStep } from "@/components/trip/route-step";
import { SavingCard } from "@/components/trip/saving-card";
import { StaysStep } from "@/components/trip/stays-step";
import { TravelersStep } from "@/components/trip/travelers-step";
import { TextField, type TripEdit } from "@/components/trip/trip-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useApp, useObservable } from "@/lib/app-context";
import type { TripPlan } from "@/trip/trip-plan";

const STEPS = [
  ["who", "Who and when"],
  ["route", "Route"],
  ["stays", "Stays"],
  ["car", "Car and one-offs"],
  ["rates", "Assumptions"],
] as const;
type Step = (typeof STEPS)[number][0];

export function TripPage() {
  const { id = "" } = useParams();
  const { trips } = useApp();
  const { error } = useObservable(trips);
  const trip = trips.find(id);
  if (!trip) {
    return (
      <p>
        There's no such trip in this browser.{" "}
        <Link to="/trips" className="underline">
          See planned trips
        </Link>
      </p>
    );
  }
  return (
    <>
      {error && <ErrorBanner text={error} onDismiss={() => trips.dismissError()} />}
      <TripEditor key={trip.id} trip={trip} />
    </>
  );
}

function TripEditor({ trip }: { trip: TripPlan }) {
  const { trips } = useApp();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const step: Step = STEPS.find(([key]) => key === search.get("step"))?.[0] ?? "who";
  const index = STEPS.findIndex(([key]) => key === step);
  const go = (to: Step) => setSearch({ step: to }, { replace: true });
  const [tracking, setTracking] = useState(() => Object.keys(trip.actuals).length > 0);
  const edit: TripEdit = (change) => trips.change(trip.id, change);
  const estimate = trip.estimate();

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="icon-sm" asChild>
          <Link to="/trips" aria-label="All trips">
            <ArrowLeft />
          </Link>
        </Button>
        <span className="min-w-48 flex-1 [&_input]:text-lg [&_input]:font-semibold">
          <TextField
            required
            label="Trip name"
            text={trip.name}
            onSave={(name) => edit((t) => t.rename(name))}
          />
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const copy = trips.duplicate(trip.id);
            if (copy) void navigate(`/trips/${copy}`);
          }}
        >
          <Copy /> Copy
        </Button>
        <Confirm
          title={`Delete ${trip.name}?`}
          text="The trip and anything logged against it are deleted from this browser. This can't be undone."
          onConfirm={() => {
            trips.remove(trip.id);
            void navigate("/trips");
          }}
        >
          <Button variant="ghost" size="icon-sm" aria-label="Delete this trip">
            <Trash2 />
          </Button>
        </Confirm>
      </div>
      <section aria-label="Trip total" className="grid grid-cols-3 gap-3">
        {(["low", "expected", "high"] as const).map((column) => (
          <Card key={column} className="gap-1 px-4 py-3 shadow-none">
            <span className="text-xs text-muted-foreground capitalize">{column}</span>
            <span
              className={`text-sm font-semibold sm:text-xl ${column === "expected" ? "" : "text-muted-foreground"}`}
            >
              <Amount minor={estimate.total[column]} currency="USD" />
            </span>
          </Card>
        ))}
      </section>
      <Card className="gap-4 py-4 shadow-none">
        <nav aria-label="Steps" className="flex gap-1 overflow-x-auto border-b px-4 pb-3">
          {STEPS.map(([key, label], i) => (
            <Button
              key={key}
              variant={key === step ? "secondary" : "ghost"}
              size="sm"
              aria-current={key === step ? "step" : undefined}
              onClick={() => go(key)}
            >
              {i + 1}. {label}
            </Button>
          ))}
        </nav>
        <CardContent className="grid gap-4 px-4">
          {step === "who" && <TravelersStep trip={trip} estimate={estimate} edit={edit} />}
          {step === "route" && <RouteStep trip={trip} estimate={estimate} edit={edit} />}
          {step === "stays" && <StaysStep trip={trip} estimate={estimate} edit={edit} />}
          {step === "car" && <CarStep trip={trip} edit={edit} />}
          {step === "rates" && <AssumptionsStep trip={trip} edit={edit} />}
          <div className="flex justify-between border-t pt-3">
            <Button variant="ghost" disabled={index === 0} onClick={() => go(STEPS[index - 1]![0])}>
              <ArrowLeft /> Back
            </Button>
            {index < STEPS.length - 1 && (
              <Button variant="outline" onClick={() => go(STEPS[index + 1]![0])}>
                Next <ArrowRight />
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
      <EstimateCard
        trip={trip}
        estimate={estimate}
        tracking={tracking}
        onTrack={setTracking}
        edit={edit}
      />
      <SavingCard trip={trip} expected={estimate.total.expected} edit={edit} />
    </>
  );
}
