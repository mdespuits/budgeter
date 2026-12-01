import {
  type CategoryView,
  type Currency,
  Money,
  type MonthSummaryView,
  Period,
} from "@budget/core";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const axis = { fill: "var(--muted-foreground)", fontSize: 12 };
const tooltip = {
  contentStyle: {
    background: "var(--popover)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    fontSize: 13,
  },
  itemStyle: { color: "var(--popover-foreground)" },
  labelStyle: { color: "var(--muted-foreground)" },
};

const legendText = (value: string) => <span className="text-sm text-foreground">{value}</span>;
const compact = (minor: number) =>
  (minor / 100).toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
const full = (currency: Currency) => (value: unknown) => Money.of(Number(value), currency).format();
const shorten = (name: string) => (name.length > 12 ? `${name.slice(0, 11)}…` : name);

export function CategoryChart({
  categories,
  currency,
}: {
  categories: CategoryView[];
  currency: Currency;
}) {
  const rows = categories.map((category) => ({
    id: String(category.id),
    name: category.name,
    Assigned: category.totals.assigned[currency],
    Actual: category.totals.actual[currency],
  }));
  const names = new Map(rows.map((row) => [row.id, row.name]));
  return (
    <>
      <ResponsiveContainer width="100%" height={70 + rows.length * 52}>
        <BarChart data={rows} layout="vertical" barGap={2} margin={{ right: 12 }}>
          <CartesianGrid horizontal={false} stroke="var(--border)" />
          <XAxis
            type="number"
            tick={axis}
            tickFormatter={compact}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            type="category"
            dataKey="id"
            width={92}
            interval={0}
            tick={axis}
            tickLine={false}
            axisLine={false}
            tickFormatter={(id: string) => shorten(names.get(id) ?? "")}
          />
          <Tooltip
            {...tooltip}
            cursor={{ fill: "var(--muted)" }}
            formatter={full(currency)}
            labelFormatter={(id) => names.get(String(id)) ?? ""}
          />
          <Legend formatter={legendText} itemSorter={null} />
          <Bar
            dataKey="Assigned"
            fill="var(--chart-assigned)"
            barSize={14}
            radius={[0, 4, 4, 0]}
            isAnimationActive={false}
          />
          <Bar
            dataKey="Actual"
            fill="var(--chart-actual)"
            barSize={14}
            radius={[0, 4, 4, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
      <DataTable
        first="Category"
        columns={["Assigned", "Actual"]}
        rows={rows.map((r) => ({ key: r.id, name: r.name, values: [r.Assigned, r.Actual] }))}
        currency={currency}
      />
    </>
  );
}

const SERIES = [
  ["Income", "income", "var(--chart-income)"],
  ["Assigned", "assigned", "var(--chart-assigned)"],
  ["Actual", "actual", "var(--chart-actual)"],
] as const;

export function TrendChart({
  months,
  currency,
}: {
  months: MonthSummaryView[];
  currency: Currency;
}) {
  const rows = months.map(({ period, totals }) => ({
    period,
    label: Period.parse(period).label("short"),
    Income: totals.income[currency],
    Assigned: totals.assigned[currency],
    Actual: totals.actual[currency],
  }));
  return (
    <>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={rows} margin={{ top: 8, right: 24, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="label"
            tick={axis}
            tickLine={false}
            axisLine={false}
            minTickGap={16}
            padding={{ left: 24, right: 12 }}
          />
          <YAxis tick={axis} tickFormatter={compact} tickLine={false} axisLine={false} width={48} />
          <Tooltip {...tooltip} cursor={{ stroke: "var(--border)" }} formatter={full(currency)} />
          <Legend formatter={legendText} itemSorter={null} />
          {SERIES.map(([name, , color]) => (
            <Line
              key={name}
              dataKey={name}
              stroke={color}
              strokeWidth={2}
              dot={{ r: 4, fill: color, stroke: "var(--card)", strokeWidth: 2 }}
              activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
      <DataTable
        first="Month"
        columns={SERIES.map(([name]) => name)}
        rows={rows.map((r) => ({
          key: r.period,
          name: r.label,
          values: SERIES.map(([name]) => r[name]),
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
