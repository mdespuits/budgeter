import { Money } from "@budget/core";
import { Amount } from "@/components/fields";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CostRange } from "@/trip/cost-range";
import { COST_GROUPS, type CostLine, type TripEstimate } from "@/trip/trip-estimate";
import type { TripPlan } from "@/trip/trip-plan";
import { Check, OptionalUsdField, type TripEdit } from "./trip-fields";

const ROW = "grid grid-cols-3 gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,1fr)_repeat(3,6.5rem)]";

export function EstimateCard({
  trip,
  estimate,
  tracking,
  onTrack,
  edit,
}: {
  trip: TripPlan;
  estimate: TripEstimate;
  tracking: boolean;
  onTrack: (tracking: boolean) => void;
  edit: TripEdit;
}) {
  const spent = estimate.actuals(trip.actuals);
  return (
    <Card className="gap-3 py-4 shadow-none" aria-label="Estimate">
      <CardHeader className="flex flex-wrap items-center gap-2 px-4">
        <CardTitle className="mr-auto">Estimate</CardTitle>
        <Check label="Log what was spent" checked={tracking} onChange={onTrack} />
      </CardHeader>
      <CardContent className="grid gap-4 px-4">
        <div className={`${ROW} text-xs text-muted-foreground`} aria-hidden>
          <span className="hidden sm:block">Item</span>
          <span className="text-right">Low</span>
          <span className="text-right">Expected</span>
          <span className="text-right">High</span>
        </div>
        {COST_GROUPS.map((group) => {
          const lines = estimate.lines.filter((line) => line.group === group);
          if (lines.length === 0) return null;
          return (
            <section key={group} className="grid gap-3" aria-label={group}>
              <h3 className="border-b pb-1 text-sm font-semibold">{group}</h3>
              {lines.map((line) => (
                <Line
                  key={line.key}
                  line={line}
                  actual={trip.actuals[line.key] ?? null}
                  tracking={tracking}
                  edit={edit}
                />
              ))}
            </section>
          );
        })}
        {estimate.lines.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Add travelers, legs and stays to see what the trip costs.
          </p>
        )}
        <section className="grid gap-3 border-t pt-3" aria-label="Totals">
          <Total label="Subtotal" range={estimate.subtotal} formula={estimate.subtotalFormula} />
          <Total
            label={`Contingency (${estimate.contingencyPercent}%)`}
            range={estimate.contingency}
            formula={estimate.contingencyFormula}
          />
          <Total label="Total" range={estimate.total} formula={estimate.totalFormula} strong />
        </section>
        {tracking && (
          <p className="text-sm" role="status">
            {spent.lines === 0 ? (
              "Type what each line really cost, once you know. Leave a line empty until then."
            ) : (
              <>
                Spent <Amount minor={spent.actual} currency="USD" /> on {spent.lines}{" "}
                {spent.lines === 1 ? "line" : "lines"}, against{" "}
                <Amount minor={spent.expected} currency="USD" /> expected for them:{" "}
                <Difference minor={spent.actual - spent.expected} />.
              </>
            )}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Line({
  line,
  actual,
  tracking,
  edit,
}: {
  line: CostLine;
  actual: number | null;
  tracking: boolean;
  edit: TripEdit;
}) {
  return (
    <div className="grid gap-1">
      <div className={ROW}>
        <span className="col-span-3 flex flex-wrap items-baseline gap-2 text-sm sm:col-span-1">
          {line.label}
          <span
            className={`rounded px-1.5 text-xs ${line.fixed ? "bg-secondary text-secondary-foreground" : "border text-muted-foreground"}`}
          >
            {line.fixed ? "Fixed" : "Estimate"}
          </span>
        </span>
        <Cells range={line.range} label={line.label} />
      </div>
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground/80">
          {line.formula} = {Money.of(line.range.expected, "USD").format()}.
        </span>{" "}
        {line.why}
      </p>
      {tracking && (
        <div className="grid grid-cols-[auto_9rem_auto] items-center gap-2 text-sm">
          <span className="text-muted-foreground">Actual</span>
          <OptionalUsdField
            label={`${line.label} actual`}
            minor={actual}
            fallback={null}
            onSave={(spent) => edit((t) => t.recordActual(line.key, spent))}
          />
          {actual !== null && <Difference minor={actual - line.range.expected} />}
        </div>
      )}
    </div>
  );
}

function Total({
  label,
  range,
  formula,
  strong = false,
}: {
  label: string;
  range: CostRange;
  formula: string;
  strong?: boolean;
}) {
  return (
    <div className="grid gap-1">
      <div className={`${ROW} ${strong ? "font-semibold sm:text-base" : ""}`}>
        <span className="col-span-3 text-sm sm:col-span-1">{label}</span>
        <Cells range={range} label={label} />
      </div>
      <p className="text-xs text-muted-foreground">{formula}</p>
    </div>
  );
}

function Cells({ range, label }: { range: CostRange; label: string }) {
  return (
    <>
      {(["low", "expected", "high"] as const).map((column) => (
        <span
          key={column}
          className="text-right text-sm tabular-nums"
          aria-label={`${label}, ${column}`}
        >
          <Amount minor={range[column]} currency="USD" />
        </span>
      ))}
    </>
  );
}

function Difference({ minor }: { minor: number }) {
  if (minor === 0) return <span className="text-muted-foreground">as expected</span>;
  const amount = Money.of(Math.abs(minor), "USD").format();
  return minor > 0 ? (
    <span className="font-medium text-destructive">{amount} over</span>
  ) : (
    <span className="text-muted-foreground">{amount} under</span>
  );
}
