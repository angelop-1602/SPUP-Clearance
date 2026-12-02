import { useEffect, useRef, useState } from "react";
import type { ConfirmationDialogProps } from "@/components/ui/ConfirmationDialog";

type ConfirmationOptions = Pick<ConfirmationDialogProps, "title" | "description" | "confirmText" | "cancelText" | "variant">;

export function useConfirmation() {
  const [options, setOptions] = useState<ConfirmationOptions | null>(null);
  const resolve = useRef<((confirmed: boolean) => void) | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => () => {
    resolve.current?.(false);
    resolve.current = null;
  }, []);

  function finish(confirmed: boolean) {
    const reply = resolve.current;
    resolve.current = null;
    setOptions(null);
    reply?.(confirmed);
  }

  function confirm(nextOptions: ConfirmationOptions) {
    if (resolve.current) return Promise.resolve(false);
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return new Promise<boolean>((reply) => {
      resolve.current = reply;
      setOptions(nextOptions);
    });
  }

  const dialogProps = options ? {
    ...options,
    isOpen: true,
    onConfirm: () => finish(true),
    onOpenChange: (open: boolean) => { if (!open && resolve.current) finish(false); },
    onCloseAutoFocus: (event: Event) => {
      if (opener.current?.isConnected) {
        event.preventDefault();
        opener.current.focus();
      }
    },
  } : null;

  return { confirm, dialogProps };
}
