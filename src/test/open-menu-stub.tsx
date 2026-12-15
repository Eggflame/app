import type { ReactNode } from "react";

type Props = { children?: ReactNode; disabled?: boolean };

const pass = ({ children }: Props) => <>{children}</>;
const item = ({ children, disabled }: Props) => (
  <div
    role="menuitem"
    tabIndex={-1}
    aria-disabled={disabled ? "true" : undefined}
  >
    {children}
  </div>
);

export const DropdownMenu = pass;
export const DropdownMenuTrigger = pass;
export const DropdownMenuContent = ({ children }: Props) => (
  <div role="menu">{children}</div>
);
export const DropdownMenuItem = item;
export const DropdownMenuCheckboxItem = item;
export const DropdownMenuRadioItem = item;
export const DropdownMenuRadioGroup = pass;
export const DropdownMenuLabel = pass;
export const DropdownMenuSeparator = () => <hr />;
export const DropdownMenuSub = pass;
export const DropdownMenuSubTrigger = item;
export const DropdownMenuSubContent = pass;
