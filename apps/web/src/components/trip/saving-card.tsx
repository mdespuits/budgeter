import { Money } from "@budget/core";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PAY_SCHEDULE_LABELS, adviseSaving } from "@/trip/saving-plan";
import { PAY_SCHEDULES, type TripPlan } from "@/trip/trip-plan";
import { Choice, Field, type TripEdit, UsdField } from "./trip-fields";

export function SavingCard({
  trip,
  expected,
  edit,
}: {
  trip: TripPlan;
  expected: number;
  edit: TripEdit;
}) {
  const [today] = useState(() => new Date());
  const { payEvery, saved } = trip.saving;
  const advice = adviseSaving(expected, saved, payEvery, trip.startDate, today);
  const usd = (minor: number) => Money.of(minor, "USD").format();
  const leaving = new Date(`${trip.startDate}T12:00:00`).toLocaleDateString("en-US", {
    dateStyle: "long",
  });

  return (
    <Card className="gap-3 py-4 shadow-none">
      <CardHeader className="px-4">
        <CardTitle>Setting money aside</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 px-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[12rem_10rem]">
          <Field text="I'm paid">
            <Choice
              label="Pay schedule"
              value={payEvery}
              options={PAY_SCHEDULES.map(
                (schedule) => [schedule, PAY_SCHEDULE_LABELS[schedule].label] as const,
              )}
              onChange={(next) => edit((t) => t.planSaving({ payEvery: next }))}
            />
          </Field>
          <Field text="Saved so far">
            <UsdField
              label="Saved so far"
              minor={saved}
              onSave={(next) => edit((t) => t.planSaving({ saved: next }))}
            />
          </Field>
        </div>
        {advice.kind === "save" && (
          <div className="grid gap-1">
            <p className="text-sm">
              Set aside <span className="text-base font-semibold">{usd(advice.each)}</span> each
              payday to have the expected {usd(expected)} by {leaving}.
            </p>
            <p className="text-xs text-muted-foreground">{advice.formula}</p>
          </div>
        )}
        {advice.kind === "covered" && (
          <p className="text-sm">What you've saved covers the expected total.</p>
        )}
        {advice.kind === "departed" && (
          <p className="text-sm">
            This trip has started. Log what was spent on the estimate to compare.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          This trip is kept only in this browser. To set money aside in your budget, add an expense
          to a month's budget yourself.
        </p>
      </CardContent>
    </Card>
  );
}
