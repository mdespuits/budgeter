import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApp, useObservable } from "@/lib/app-context";

/** Shows nothing of the app until the server says this browser may see it. */
export function SignInGate({ children }: { children: ReactNode }) {
  const { session } = useApp();
  const { status, error } = useObservable(session);
  useEffect(() => void session.check(), [session]);

  if (status === "signed-in") return children;
  if (status === "checking") return <p className="p-4 text-muted-foreground">Loading…</p>;
  if (status === "signed-out") return <SignInForm />;
  return (
    <div role="alert" className="grid justify-items-start gap-3 p-4">
      <p>{error}</p>
      <Button onClick={() => session.check()}>Try again</Button>
    </div>
  );
}

function SignInForm() {
  const { session } = useApp();
  const { busy, error } = useObservable(session);
  const [password, setPassword] = useState("");
  return (
    <main className="mx-auto max-w-sm px-4 pt-24">
      <Card className="px-4 py-4 shadow-none">
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void session.signIn(password);
          }}
        >
          <h1 className="text-xl font-semibold">Budget</h1>
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            Sign in
          </Button>
        </form>
      </Card>
    </main>
  );
}
