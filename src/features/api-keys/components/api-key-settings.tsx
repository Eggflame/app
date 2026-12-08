"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useId, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import { CopyButton } from "@/components/shared/copy-button";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createApiKeyAction } from "@/features/api-keys/actions/create-api-key";
import { revokeApiKeyAction } from "@/features/api-keys/actions/revoke-api-key";
import { ApiKeyList } from "@/features/api-keys/components/api-key-list";
import type { ApiKeyRow } from "@/features/api-keys/db";
import {
  type CreateApiKeyInput,
  createApiKeySchema,
} from "@/features/api-keys/schema";
import { whenSucceeded } from "@/lib/when-succeeded";

interface ApiKeySettingsProps {
  keys: ApiKeyRow[];
  locale: string;
}

export function ApiKeySettings({ keys, locale }: ApiKeySettingsProps) {
  const [createdKey, setCreatedKey] = useState<string | null>(null);

  const revoke = useAction(revokeApiKeyAction, {
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Could not revoke the key");
    },
  });

  return (
    <div className="flex flex-col gap-6">
      {createdKey ? (
        <NewKeyNotice value={createdKey} onDone={() => setCreatedKey(null)} />
      ) : (
        <CreateApiKeyForm onCreated={setCreatedKey} />
      )}
      <ApiKeyList
        keys={keys}
        locale={locale}
        revokingId={revoke.isPending ? (revoke.input?.keyId ?? null) : null}
        onRevoke={(keyId) =>
          whenSucceeded(revoke.executeAsync({ keyId }), () =>
            toast.success("API key revoked"),
          )
        }
      />
    </div>
  );
}

function CreateApiKeyForm({ onCreated }: { onCreated: (key: string) => void }) {
  const nameId = useId();
  const form = useForm<CreateApiKeyInput>({
    resolver: zodResolver(createApiKeySchema),
    defaultValues: { name: "" },
  });

  const { executeAsync, isPending } = useAction(createApiKeyAction, {
    onSuccess: ({ data }) => {
      form.reset({ name: "" });
      if (data) onCreated(data.key);
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Could not create the key");
    },
  });

  async function onSubmit(values: CreateApiKeyInput) {
    await executeAsync(values);
  }

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex max-w-md flex-col gap-3"
    >
      <FieldSet>
        <FieldGroup>
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid || undefined}>
                <FieldLabel htmlFor={nameId}>Key name</FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    {...field}
                    id={nameId}
                    placeholder="Reporting job"
                    autoComplete="off"
                    aria-invalid={fieldState.invalid || undefined}
                    className="flex-1"
                  />
                  <Button type="submit" variant="outline" disabled={isPending}>
                    {isPending && (
                      <SpinnerIcon className="size-4 animate-spin" />
                    )}
                    Create key
                  </Button>
                </div>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        </FieldGroup>
      </FieldSet>
    </form>
  );
}

function NewKeyNotice({
  value,
  onDone,
}: {
  value: string;
  onDone: () => void;
}) {
  return (
    <div
      role="status"
      className="flex max-w-xl flex-col gap-3 rounded-xl border bg-card p-4"
    >
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">
          Copy your new API key
        </p>
        <p className="text-xs text-muted-foreground">
          You will not see it again. Store it somewhere safe.
        </p>
      </div>
      <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2">
        <code
          data-testid="new-api-key"
          className="min-w-0 flex-1 break-all font-mono text-xs text-foreground"
        >
          {value}
        </code>
        <CopyButton text={value} label="Copy API key" />
      </div>
      <div>
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
