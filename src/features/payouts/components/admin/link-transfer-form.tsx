"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { SpinnerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminLinkPayoutTransferAction } from "@/features/payouts/actions";
import { linkPayoutTransferSchema } from "@/features/payouts/schema";

const formSchema = linkPayoutTransferSchema.omit({ payoutId: true });

export function LinkTransferForm({
  payoutId,
  offerVatInclusive,
}: {
  payoutId: string;
  offerVatInclusive: boolean;
}) {
  const router = useRouter();
  const form = useForm<
    z.input<typeof formSchema>,
    unknown,
    z.output<typeof formSchema>
  >({
    resolver: zodResolver(formSchema),
    defaultValues: { transferId: "", amountIncludesVat: false },
  });
  const { executeAsync, isPending } = useAction(adminLinkPayoutTransferAction);

  const onSubmit = form.handleSubmit(async (values) => {
    const result = await executeAsync({ payoutId, ...values });
    const message =
      result?.serverError ??
      result?.validationErrors?.transferId?._errors?.[0] ??
      (result?.data ? null : "Could not link the transfer");
    if (message) {
      form.setError("transferId", { message });
      return;
    }
    if (result?.data?.issuanceFailed) {
      toast.warning(
        "Transfer linked, but the self-billed invoice could not be issued. Retry it from this page.",
      );
    } else {
      toast.success("Transfer linked");
    }
    router.refresh();
  });

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-3">
      <Controller
        control={form.control}
        name="transferId"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="link-transfer-id">
              Link a transfer made in the Stripe dashboard
            </FieldLabel>
            <div className="flex max-w-md gap-2">
              <Input
                {...field}
                id="link-transfer-id"
                placeholder="tr_..."
                autoComplete="off"
                spellCheck={false}
                aria-invalid={fieldState.invalid}
                className="font-mono"
              />
              <Button type="submit" variant="outline" disabled={isPending}>
                {isPending && <SpinnerIcon className="size-3.5 animate-spin" />}
                Link
              </Button>
            </div>
            <FieldError errors={[fieldState.error]} />
          </Field>
        )}
      />
      {offerVatInclusive && (
        <Controller
          control={form.control}
          name="amountIncludesVat"
          render={({ field }) => (
            <Field orientation="horizontal">
              <Checkbox
                id="link-transfer-includes-vat"
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
              <FieldLabel htmlFor="link-transfer-includes-vat">
                Amount includes 21% VAT
              </FieldLabel>
            </Field>
          )}
        />
      )}
    </form>
  );
}
