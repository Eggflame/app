import { useRef } from "react";

type Saved = { element: HTMLElement; menuButtonId: string | null };

function save(active: Element | null): Saved | null {
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  const menu = active.closest('[role="menu"]');
  return {
    element: active,
    menuButtonId: menu?.getAttribute("aria-labelledby") ?? null,
  };
}

function restore({ element, menuButtonId }: Saved) {
  if (document.activeElement && document.activeElement !== document.body) {
    return;
  }
  const target = element.isConnected
    ? element
    : menuButtonId
      ? document.getElementById(menuButtonId)
      : null;
  target?.focus();
}

export function useReturnFocus({
  onOpenAutoFocus,
  onCloseAutoFocus,
}: {
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const saved = useRef<Saved | null>(null);
  return {
    onOpenAutoFocus: (event: Event) => {
      saved.current = save(document.activeElement);
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event);
      const current = saved.current;
      saved.current = null;
      if (event.defaultPrevented || !current) return;
      setTimeout(() => restore(current));
    },
  };
}
