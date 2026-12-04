import type { Period } from "@budget/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";

export function MonthNav({ period, to }: { period: Period; to: (period: Period) => string }) {
  return (
    <nav aria-label="Month" className="flex items-center rounded-full border bg-card p-1">
      <Button variant="ghost" size="icon-sm" asChild>
        <Link
          to={to(period.previous())}
          aria-label={`Previous month, ${period.previous().label()}`}
        >
          <ChevronLeft />
        </Link>
      </Button>
      <span className="min-w-24 text-center text-sm font-medium">{period.label("short")}</span>
      <Button variant="ghost" size="icon-sm" asChild>
        <Link to={to(period.next())} aria-label={`Next month, ${period.next().label()}`}>
          <ChevronRight />
        </Link>
      </Button>
    </nav>
  );
}
