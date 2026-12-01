import type { Period } from "@budget/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";

export function MonthNav({ period, to }: { period: Period; to: (period: Period) => string }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon" asChild>
        <Link to={to(period.previous())} aria-label="Previous month">
          <ChevronLeft />
        </Link>
      </Button>
      <h1 className="min-w-40 text-center text-xl font-semibold">{period.label()}</h1>
      <Button variant="ghost" size="icon" asChild>
        <Link to={to(period.next())} aria-label="Next month">
          <ChevronRight />
        </Link>
      </Button>
    </div>
  );
}
