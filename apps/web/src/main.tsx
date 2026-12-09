import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { ApiClient } from "@/api/api-client";
import { SignInGate } from "@/components/sign-in";
import { Shell } from "@/components/shell";
import { AppContext } from "@/lib/app-context";
import { BudgetPage } from "@/pages/budget-page";
import { DashboardPage } from "@/pages/dashboard-page";
import { TransactionsPage } from "@/pages/transactions-page";
import { CashPage } from "@/pages/cash-page";
import { DataPage } from "@/pages/data-page";
import { TripPage } from "@/pages/trip-page";
import { TripsPage } from "@/pages/trips-page";
import { Preferences } from "@/state/preferences";
import { SessionStore } from "@/state/session-store";
import { StatementStore } from "@/state/statement-store";
import { StoreRegistry } from "@/state/store-registry";
import { SyncStore } from "@/state/sync-store";
import { TransferStore } from "@/state/transfer-store";
import { BrowserTripStorage, TripStore } from "@/state/trip-store";
import "./index.css";

const api = new ApiClient();
const stores = new StoreRegistry(api);
const services = {
  stores,
  session: new SessionStore(api),
  transfer: new TransferStore(api, stores),
  statements: new StatementStore(api, stores),
  sync: new SyncStore(api, stores),
  preferences: new Preferences(),
  trips: new TripStore(new BrowserTripStorage()),
};

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "budget/:period", element: <BudgetPage /> },
      { path: "transactions", element: <TransactionsPage /> },
      { path: "cash", element: <CashPage /> },
      { path: "trips", element: <TripsPage /> },
      { path: "trips/:id", element: <TripPage /> },
      { path: "data", element: <DataPage /> },
      { path: "*", element: <p>There is nothing at this address.</p> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <AppContext value={services}>
    <SignInGate>
      <RouterProvider router={router} />
    </SignInGate>
  </AppContext>,
);
