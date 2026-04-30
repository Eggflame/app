import type * as React from "react";

// Brand and Creator have migrated to dedicated /admin/{entity}/new routes.
// The remaining entries still use the modal pattern until their dedicated
// routes land.
export type EntityModalType = "campaign" | "invoice" | null;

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
