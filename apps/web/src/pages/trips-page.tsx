import { Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ErrorBanner } from "@/components/error-banner";
import { Amount } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useApp, useObservable } from "@/lib/app-context";

export function TripsPage() {
  const { trips } = useApp();
  const state = useObservable(trips);

  return (
    <>
      <h1>Planned trips</h1>
      {state.error && <ErrorBanner text={state.error} onDismiss={() => trips.dismissError()} />}
      <p className="text-sm text-muted-foreground">
        Trips are kept only in this browser. They aren't sent to the budget server or included in
        exports, and nothing is looked up online.
      </p>
      {state.unreadable > 0 && (
        <p className="text-sm text-muted-foreground">
          {state.unreadable} saved {state.unreadable === 1 ? "trip" : "trips"} can't be read by this
          version. They're kept as they are.
        </p>
      )}
      {state.trips.map((trip) => {
        const { total } = trip.estimate();
        return (
          <Link key={trip.id} to={`/trips/${trip.id}`} className="rounded-xl">
            <Card className="gap-1 px-4 py-3 shadow-none hover:bg-accent">
              <span className="font-medium">{trip.name}</span>
              <span className="text-sm text-muted-foreground">
                Leaving{" "}
                {new Date(`${trip.startDate}T12:00:00`).toLocaleDateString("en-US", {
                  dateStyle: "medium",
                })}{" "}
                · expected <Amount minor={total.expected} currency="USD" /> (
                <Amount minor={total.low} currency="USD" />–
                <Amount minor={total.high} currency="USD" />)
              </span>
            </Card>
          </Link>
        );
      })}
      <NewTrip />
    </>
  );
}

function NewTrip() {
  const { trips } = useApp();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const id = trips.plan(name, date);
    if (id) void navigate(`/trips/${id}`);
  };

  return (
    <Card className="gap-3 py-4 shadow-none">
      <CardHeader className="px-4">
        <CardTitle>Plan a trip</CardTitle>
      </CardHeader>
      <CardContent className="px-4">
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Trip name"
            placeholder="Trip name"
            autoComplete="off"
            className="min-w-40 flex-1"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Input
            type="date"
            aria-label="Leaving on"
            className="w-auto"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          <Button type="submit">
            <Plus /> Start
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
