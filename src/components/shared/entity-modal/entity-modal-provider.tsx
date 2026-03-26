"use client";

import * as React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { CreateBrandModalContent } from "@/features/brands/components/admin/create-brand-modal-content";
import { CreateCampaignModalContent } from "@/features/campaigns/components/admin/create-campaign-modal-content";
import { CreateCreatorModalContent } from "@/features/creators/components/admin/create-creator-modal-content";
import { CreateInvoiceModalContent } from "@/features/invoices/components/admin/create-invoice-modal-content";
import { EntityCreationModal } from "./entity-creation-modal";
import type { EntityModalContextValue, EntityModalType } from "./types";

const EntityModalContext = createContext<EntityModalContextValue | null>(null);

export function useEntityModal() {
  const context = useContext(EntityModalContext);
  if (!context) {
    throw new Error("useEntityModal must be used within EntityModalProvider");
  }
  return context;
}

interface EntityModalProviderProps {
  children: React.ReactNode;
  entityOptions: {
    brands: { id: string; name: string }[];
    creators: { id: string; name: string }[];
  };
}

export function EntityModalProvider({
  children,
  entityOptions,
}: EntityModalProviderProps) {
  const [activeModal, setActiveModal] = useState<EntityModalType>(null);
  const [defaults, setDefaults] = useState<Record<string, unknown>>({});

  const openModal = useCallback(
    (type: EntityModalType, newDefaults?: Record<string, unknown>) => {
      setDefaults(newDefaults ?? {});
      setActiveModal(type);
    },
    [],
  );

  const closeModal = useCallback(() => {
    setActiveModal(null);
    setDefaults({});
  }, []);

  const value = useMemo(
    () => ({
      activeModal,
      openModal,
      closeModal,
      defaults,
      entityOptions,
    }),
    [activeModal, openModal, closeModal, defaults, entityOptions],
  );

  return (
    <EntityModalContext.Provider value={value}>
      {children}
      <EntityModalRenderer />
    </EntityModalContext.Provider>
  );
}

function EntityModalRenderer() {
  const { activeModal, closeModal, entityOptions } = useEntityModal();
  const [createMore, setCreateMore] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const contentRef = React.useRef<{ submit: () => void; isPending: boolean }>(
    null,
  );

  // Sync pending state from content component
  React.useEffect(() => {
    if (contentRef.current) {
      setIsPending(contentRef.current.isPending);
    }
  }, []);

  if (!activeModal) return null;

  const handleSubmit = () => {
    if (contentRef.current) {
      contentRef.current.submit();
    }
  };

  return (
    <>
      {activeModal === "brand" && (
        <EntityCreationModal
          open={true}
          onOpenChange={(open: boolean) => !open && closeModal()}
          breadcrumb={{ parent: "Admin", current: "New Brand" }}
          submitLabel="Create Brand"
          isPending={isPending}
          onSubmit={handleSubmit}
          createMore={createMore}
          onCreateMoreChange={setCreateMore}
        >
          <CreateBrandModalContent
            ref={contentRef}
            onSuccess={closeModal}
            createMore={createMore}
          />
        </EntityCreationModal>
      )}
      {/* Other modals will follow the same pattern */}
      {activeModal === "creator" && (
        <EntityCreationModal
          open={true}
          onOpenChange={(open: boolean) => !open && closeModal()}
          breadcrumb={{ parent: "Admin", current: "New Creator" }}
          submitLabel="Create Creator"
          isPending={isPending}
          onSubmit={handleSubmit}
          createMore={createMore}
          onCreateMoreChange={setCreateMore}
        >
          <CreateCreatorModalContent
            ref={contentRef}
            onSuccess={closeModal}
            createMore={createMore}
          />
        </EntityCreationModal>
      )}
      {activeModal === "campaign" && (
        <EntityCreationModal
          open={true}
          onOpenChange={(open: boolean) => !open && closeModal()}
          breadcrumb={{ parent: "Admin", current: "New Campaign" }}
          submitLabel="Create Campaign"
          isPending={isPending}
          onSubmit={handleSubmit}
          createMore={createMore}
          onCreateMoreChange={setCreateMore}
        >
          <CreateCampaignModalContent
            ref={contentRef}
            onSuccess={closeModal}
            createMore={createMore}
            entityOptions={entityOptions}
          />
        </EntityCreationModal>
      )}
      {activeModal === "invoice" && (
        <EntityCreationModal
          open={true}
          onOpenChange={(open: boolean) => !open && closeModal()}
          breadcrumb={{ parent: "Admin", current: "New Invoice" }}
          submitLabel="Create Invoice"
          isPending={isPending}
          onSubmit={handleSubmit}
          createMore={createMore}
          onCreateMoreChange={setCreateMore}
        >
          <CreateInvoiceModalContent
            ref={contentRef}
            onSuccess={closeModal}
            createMore={createMore}
            entityOptions={entityOptions}
          />
        </EntityCreationModal>
      )}
    </>
  );
}
