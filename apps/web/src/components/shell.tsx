import { type Currency, Period } from "@budget/core";
import { Moon, Sun } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useParams, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useApp, useObservable } from "@/lib/app-context";

export function Shell() {
  const { preferences } = useApp();
  const { currency, theme } = useObservable(preferences);
  const params = useParams();
  const [search] = useSearchParams();
  const [today] = useState(() => Period.containing(new Date()).toString());
  const period = params.period ?? search.get("period") ?? today;
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-1 py-2 sm:px-2.5 text-sm font-medium ${isActive ? "bg-accent" : "text-muted-foreground hover:text-foreground"}`;

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 px-4 pb-16">
      <header className="flex flex-wrap items-center gap-1 border-b sm:gap-2 py-3">
        <nav className="mr-auto flex sm:gap-1">
          <NavLink to={`/?period=${period}`} end className={link}>
            Dashboard
          </NavLink>
          <NavLink to={`/budget/${period}`} className={link}>
            Budget
          </NavLink>
          <NavLink to="/data" className={link}>
            Data
          </NavLink>
        </nav>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          aria-label="Show totals in"
          value={currency}
          onValueChange={(value) => value && preferences.showIn(value as Currency)}
        >
          <ToggleGroupItem value="USD">USD</ToggleGroupItem>
          <ToggleGroupItem value="MXN">MXN</ToggleGroupItem>
        </ToggleGroup>
        <Button
          variant="ghost"
          size="icon"
          aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
          onClick={() => preferences.toggleTheme()}
        >
          {theme === "dark" ? <Sun /> : <Moon />}
        </Button>
      </header>
      <main className="grid min-w-0 grid-cols-1 gap-5">
        <Outlet />
      </main>
    </div>
  );
}
