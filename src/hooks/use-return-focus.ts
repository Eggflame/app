import { useRef } from "react";

function returnTarget(active: Element | null): HTMLElement | null {
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  const menu = active.closest('[role="menu"]');
  const labelledBy = menu?.getAttribute("aria-labelledby");
  if (!menu) return active;
  return labelledBy ? document.getElementById(labelledBy) : null;
}

export function useReturnFocus({
  onOpenAutoFocus,
  onCloseAutoFocus,
}: {
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const target = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: (event: Event) => {
      target.current = returnTarget(document.activeElement);
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event);
      const element = target.current;
      target.current = null;
      if (event.defaultPrevented || !element?.isConnected) return;
      event.preventDefault();
      element.focus();
    },
  };
}
