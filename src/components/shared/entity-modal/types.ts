import type * as React from "react";

// Brand, Creator, and Campaign have migrated to dedicated /admin/{entity}/new
// routes. Invoice creation still uses the modal pattern.
export type EntityModalType = "invoice" | null;

export type EntityModalContextValue = {
  activeModal: EntityModalType;
  openModal: (
    type: EntityModalType,
    defaults?: Record<string, unknown>,
  ) => void;
  closeModal: () => void;
  defaults: Record<string, unknown>;
  entityOptions: {
    brands: { id: string; name: string }[];
    creators: { id: string; name: string }[];
    verifiedCreators: { id: string; name: string }[];
    campaigns: { id: string; name: string; currency: string }[];
  };
};

export type EntityCreationModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  breadcrumb: { parent: string; current: string };
  submitLabel: string;
  isPending: boolean;
  onSubmit: () => void;
  children: React.ReactNode;
};
