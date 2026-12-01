import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ErrorBanner({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center gap-2 rounded-lg border border-destructive/50 bg-card py-1 pl-3 text-sm text-destructive"
    >
      <span className="flex-1">{text}</span>
      <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={onDismiss}>
        <X />
      </Button>
    </div>
  );
}
