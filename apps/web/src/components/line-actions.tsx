import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Confirm } from "./confirm";

export function LineActions({
  name,
  position,
  count,
  onMove,
  onRemove,
  confirm,
}: {
  name: string;
  position: number;
  count: number;
  onMove: (position: number) => void;
  onRemove: () => void;
  /** When set, removing asks this first. */
  confirm?: string;
}) {
  const remove = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Delete ${name}`}
      onClick={confirm ? undefined : onRemove}
    >
      <Trash2 />
    </Button>
  );
  return (
    <span className="flex justify-end">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${name} up`}
        disabled={position === 0}
        onClick={() => onMove(position - 1)}
      >
        <ArrowUp />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${name} down`}
        disabled={position >= count - 1}
        onClick={() => onMove(position + 1)}
      >
        <ArrowDown />
      </Button>
      {confirm ? (
        <Confirm title={`Delete ${name}?`} text={confirm} onConfirm={onRemove}>
          {remove}
        </Confirm>
      ) : (
        remove
      )}
    </span>
  );
}
