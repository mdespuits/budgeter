import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/**
 * The whole screen on phones, a centered panel from `sm` up. The header and
 * footer stay put while the middle scrolls above the on-screen keyboard.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
  onOpenAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Read out with the title. Hidden when left out. */
  description?: string;
  footer?: ReactNode;
  children: ReactNode;
  onOpenAutoFocus?: (event: Event) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 hidden bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 sm:block" />
        <Dialog.Content
          onOpenAutoFocus={onOpenAutoFocus}
          {...(!description && { "aria-describedby": undefined })}
          className="fixed inset-0 z-50 flex flex-col bg-background data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-8 data-[state=open]:fade-in-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[min(44rem,calc(100dvh-4rem))] sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:shadow-xl"
        >
          <header className="flex h-14 shrink-0 items-center gap-2 border-b px-2 pt-[env(safe-area-inset-top)] sm:pt-0">
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
            <Dialog.Title className="mr-auto truncate font-display text-lg font-semibold">
              {title}
            </Dialog.Title>
          </header>
          {description ? (
            <Dialog.Description className="sr-only">{description}</Dialog.Description>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-5 sm:px-6 [&>*]:min-w-0">
            {children}
          </div>
          {footer && (
            <footer className="grid shrink-0 gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
              {footer}
            </footer>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A labelled block in a sheet. */
export function SheetField({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-sm font-medium">
          {label}
        </label>
      ) : (
        <span className="text-sm font-medium">{label}</span>
      )}
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** A large amount box with the currency before it, for thumbs. */
export function AmountInput({
  id,
  value,
  currency,
  onChange,
  inputRef,
  label,
}: {
  id: string;
  value: string;
  currency: string;
  onChange: (value: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
  label?: string;
}) {
  return (
    <div className="flex h-16 items-center gap-2 rounded-2xl border bg-card px-4 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
      <span className="text-sm font-medium text-muted-foreground">
        {currency === "USD" ? "US$" : "MX$"}
      </span>
      <input
        id={id}
        ref={inputRef}
        aria-label={label}
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="next"
        placeholder="0.00"
        className="w-full min-w-0 flex-1 bg-transparent font-display text-3xl font-semibold tabular-nums outline-none placeholder:text-muted-foreground/50"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
