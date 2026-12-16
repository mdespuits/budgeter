import type { Period } from "@budget/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";

/** Arrows beside the page title, which already names the month. */
export function MonthNav({ period, to }: { period: Period; to: (period: Period) => string }) {
  return (
    <nav aria-label="Month" className="flex items-center">
      <Button variant="ghost" size="icon" className="size-10" asChild>
        <Link
          to={to(period.previous())}
          aria-label={`Previous month, ${period.previous().label()}`}
        >
          <ChevronLeft />
        </Link>
      </Button>
      <Button variant="ghost" size="icon" className="size-10" asChild>
        <Link to={to(period.next())} aria-label={`Next month, ${period.next().label()}`}>
          <ChevronRight />
        </Link>
      </Button>
    </nav>
  );
}
