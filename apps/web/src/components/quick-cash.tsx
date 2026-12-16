import { Plus } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { CashSheet } from "./cash-sheet";

/** `?add=cash` on any page opens the sheet, so Back closes it and it can be bookmarked. */
export const QUICK_CASH = "add";

export function QuickCash() {
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const open = search.get(QUICK_CASH) === "cash";
  const close = () => {
    // Opened from a button here: step back, so Back doesn't reopen it.
    if ((location.state as { quickCash?: boolean } | null)?.quickCash) void navigate(-1);
    else {
      const next = new URLSearchParams(search);
      next.delete(QUICK_CASH);
      setSearch(next, { replace: true });
    }
  };
  return <CashSheet open={open} onClose={close} />;
}

/** Opens the sheet over the page that is showing. */
export function useOpenQuickCash(): () => void {
  const [search, setSearch] = useSearchParams();
  return () => {
    const next = new URLSearchParams(search);
    next.set(QUICK_CASH, "cash");
    setSearch(next, { state: { quickCash: true } });
  };
}

/** Floats above the tab bar on phones. */
export function QuickCashButton() {
  const open = useOpenQuickCash();
  return (
    <Button
      size="icon-lg"
      aria-label="Add cash"
      onClick={open}
      className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full shadow-lg lg:hidden [&_svg:not([class*='size-'])]:size-6"
    >
      <Plus />
    </Button>
  );
}
