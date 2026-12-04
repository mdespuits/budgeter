import { type Currency, Money, type MonthSummaryView, Period } from "@budget/core";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const axis = { fill: "var(--muted-foreground)", fontSize: 12 };
const compact = (minor: number) =>
  (minor / 100).toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
const monthOnly = (period: string) => {
  const { year, month } = Period.parse(period);
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "short" });
};

/**
 * Budget against spending for each month, each at its own exchange rate. The
 * legend and the table below name each series, so color is never the only cue.
 */
export function SpendingChart({
  months,
  currency,
  current,
}: {
  months: MonthSummaryView[];
  currency: Currency;
  /** The month the page is about, shaded behind its bars. */
  current: string;
}) {
  const rows = months.map(({ period, totals }) => ({
    period,
    name: Period.parse(period).label(),
    Budget: totals.assigned[currency],
    Spent: totals.actual[currency],
    Income: totals.income[currency],
  }));
  const shown = rows.some((row) => row.period === current);
  return (
    <>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={rows} barGap={2} barCategoryGap="24%" margin={{ top: 8, right: 4 }}>
          {shown && <ReferenceArea x1={current} x2={current} fill="var(--muted)" fillOpacity={1} />}
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis
            dataKey="period"
            tickFormatter={monthOnly}
            tick={axis}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={8}
          />
          <YAxis tick={axis} tickFormatter={compact} tickLine={false} axisLine={false} width={44} />
          <Tooltip
            cursor={{ fill: "var(--accent)", fillOpacity: 0.6 }}
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              fontSize: 13,
            }}
            itemStyle={{ color: "var(--popover-foreground)" }}
            labelStyle={{ color: "var(--muted-foreground)" }}
            labelFormatter={(period) => Period.parse(String(period)).label()}
            formatter={(value) => Money.of(Number(value), currency).format()}
          />
          <Legend
            align="left"
            iconType="square"
            iconSize={10}
            formatter={(value: string) => <span className="text-xs text-foreground">{value}</span>}
          />
          <Bar
            dataKey="Budget"
            fill="var(--chart-budget)"
            radius={[4, 4, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
          <Bar
            dataKey="Spent"
            fill="var(--chart-spent)"
            radius={[4, 4, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
      <DataTable
        first="Month"
        columns={["Income", "Budget", "Spent"]}
        rows={rows.map((r) => ({
          key: r.period,
          name: r.name,
          values: [r.Income, r.Budget, r.Spent],
        }))}
        currency={currency}
      />
    </>
  );
}

function DataTable({
  first,
  columns,
  rows,
  currency,
}: {
  first: string;
  columns: string[];
  rows: { key: string; name: string; values: number[] }[];
  currency: Currency;
}) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-1 text-muted-foreground">Show as a table</summary>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="text-muted-foreground">
              <th className="py-1 text-left font-normal">{first}</th>
              {columns.map((column) => (
                <th key={column} className="py-1 pl-4 text-right font-normal">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t">
                <th className="py-1.5 text-left font-normal">{row.name}</th>
                {row.values.map((value, i) => (
                  <td key={columns[i]} className="py-1.5 pl-4 text-right tabular-nums">
                    {Money.of(value, currency).format()}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
