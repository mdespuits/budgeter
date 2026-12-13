import { CURRENCIES, Period } from "@budget/core";
import {
  ArrowDownUp,
  Banknote,
  LayoutGrid,
  LogOut,
  type LucideIcon,
  Moon,
  ReceiptText,
  Plane,
  Plus,
  Sun,
  WalletCards,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useParams, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { useApp, useObservable } from "@/lib/app-context";
import { Brand } from "./brand";
import { QuickCash, QuickCashButton, useOpenQuickCash } from "./quick-cash";
import { Segmented } from "./segmented";

interface Destination {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

/** A sidebar on wide screens. On phones, a top bar and a tab bar at the bottom. */
export function Shell() {
  const params = useParams();
  const [search] = useSearchParams();
  const [today] = useState(() => Period.containing(new Date()).toString());
  const period = params.period ?? search.get("period") ?? today;
  const destinations: Destination[] = [
    { to: `/?period=${period}`, label: "Overview", icon: LayoutGrid, end: true },
    { to: `/budget/${period}`, label: "Budget", icon: WalletCards },
    { to: `/transactions?period=${period}`, label: "Transactions", icon: ReceiptText },
    { to: `/cash?period=${period}`, label: "Cash", icon: Banknote },
    { to: "/trips", label: "Trips", icon: Plane },
    { to: "/data", label: "Data", icon: ArrowDownUp },
  ];

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 border-r px-4 py-6 lg:flex">
        <div className="px-2">
          <Brand />
        </div>
        <nav aria-label="Main" className="grid gap-1">
          {destinations.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={label}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium ${
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`
              }
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <AddCashButton />
        <div className="mt-auto grid gap-4 px-2">
          <div className="grid gap-2">
            <span className="text-xs text-muted-foreground">Show totals in</span>
            <CurrencyChoice />
          </div>
          <div className="flex items-center gap-1">
            <ThemeButton />
            <SignOutButton />
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur lg:hidden">
        <span className="mr-auto">
          <Brand />
        </span>
        <CurrencyChoice />
        <ThemeButton />
        <SignOutButton compact />
      </header>

      <main className="mx-auto grid w-full max-w-6xl min-w-0 grid-cols-1 content-start gap-6 px-4 pt-6 pb-28 lg:px-10 lg:pt-10 lg:pb-12">
        <Outlet />
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {destinations.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={label}
            to={to}
            end={end}
            className={({ isActive }) =>
              `group flex flex-col items-center gap-1 py-2 text-[11px] font-medium ${
                isActive ? "text-foreground" : "text-muted-foreground"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`rounded-full px-4 py-1 ${isActive ? "bg-primary text-primary-foreground" : ""}`}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <QuickCashButton />
      <QuickCash />
    </div>
  );
}

function AddCashButton() {
  const open = useOpenQuickCash();
  return (
    <Button onClick={open} className="mx-2 justify-start">
      <Plus /> Add cash
    </Button>
  );
}

function CurrencyChoice() {
  const { preferences } = useApp();
  const { currency } = useObservable(preferences);
  return (
    <Segmented
      label="Show totals in"
      value={currency}
      options={CURRENCIES}
      onChange={(next) => preferences.showIn(next)}
    />
  );
}

function ThemeButton() {
  const { preferences } = useApp();
  const { theme } = useObservable(preferences);
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
      onClick={() => preferences.toggleTheme()}
    >
      {theme === "dark" ? <Sun /> : <Moon />}
    </Button>
  );
}

function SignOutButton({ compact = false }: { compact?: boolean }) {
  const { session, stores } = useApp();
  const { canSignOut } = useObservable(session);
  const [failed, setFailed] = useState(false);
  if (!canSignOut) return null;

  const signOut = async () => {
    await stores.settled();
    // A full reload drops everything the app was holding.
    if (await session.signOut()) location.assign("/");
    else setFailed(true);
  };
  const text = failed ? "Couldn't sign out. Try again" : "Sign out";
  return compact ? (
    <Button variant="ghost" size="icon" aria-label={text} title={text} onClick={signOut}>
      <LogOut className={failed ? "text-destructive" : ""} />
    </Button>
  ) : (
    <Button
      variant="ghost"
      size="sm"
      className={failed ? "text-destructive" : "text-muted-foreground"}
      onClick={signOut}
    >
      <LogOut /> {text}
    </Button>
  );
}
