"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { SpinnerIcon } from "@/components/icons";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatUtcShortDay } from "@/features/brand-app/home";
import { inviteTeammateAction } from "@/features/team/actions/invite-teammate";
import { removeTeammateAction } from "@/features/team/actions/remove-teammate";
import type { TeamMemberRow } from "@/features/team/members";
import {
  type InviteTeammateInput,
  inviteTeammateSchema,
} from "@/features/team/schema";
import { whenSucceeded } from "@/lib/when-succeeded";

interface TeamSettingsProps {
  members: TeamMemberRow[];
  locale: string;
}

export function TeamSettings({ members, locale }: TeamSettingsProps) {
  return (
    <div className="flex flex-col gap-6">
      <InviteTeammateForm />
      <ul className="divide-y divide-border">
        {members.map((member) => (
          <TeamMemberItem key={member.id} member={member} locale={locale} />
        ))}
      </ul>
      {members.length <= 1 && (
        <p className="text-xs text-muted-foreground">
          You are the only member on this account.
        </p>
      )}
    </div>
  );
}

function InviteTeammateForm() {
  const emailId = useId();
  const form = useForm<InviteTeammateInput>({
    resolver: zodResolver(inviteTeammateSchema),
    defaultValues: { email: "" },
    mode: "onBlur",
  });

  const { executeAsync, isPending } = useAction(inviteTeammateAction, {
    onSuccess: () => {
      form.reset({ email: "" });
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to invite teammate");
    },
  });

  async function onSubmit(values: InviteTeammateInput) {
    await whenSucceeded(executeAsync(values), () =>
      toast.success("Invitation sent"),
    );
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
            name="email"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid || undefined}>
                <FieldLabel htmlFor={emailId}>Invite teammate</FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    {...field}
                    id={emailId}
                    type="email"
                    placeholder="teammate@example.com"
                    autoComplete="email"
                    aria-invalid={fieldState.invalid || undefined}
                    className="flex-1"
                  />
                  <Button type="submit" variant="outline" disabled={isPending}>
                    {isPending && (
                      <SpinnerIcon className="size-4 animate-spin" />
                    )}
                    Send invite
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

function TeamMemberItem({
  member,
  locale,
}: {
  member: TeamMemberRow;
  locale: string;
}) {
  const { executeAsync, isPending } = useAction(removeTeammateAction, {
    onError: ({ error }) => {
      toast.error(
        error.serverError ??
          (member.isPending
            ? "Could not cancel invitation"
            : "Could not remove member"),
      );
    },
  });

  async function handleRemove() {
    await whenSucceeded(executeAsync({ memberId: member.id }), () =>
      toast.success(
        member.isPending ? "Invitation cancelled" : "Member removed",
      ),
    );
  }

  const displayName = member.isPending
    ? member.email
    : member.name || member.email;
  const subline = member.isPending
    ? `Invited on ${formatUtcShortDay(member.invitedAt, locale)}. Not accepted yet.`
    : member.name
      ? member.email
      : null;

  return (
    <li className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
      <div className="flex min-w-0 items-center gap-3">
        <div
          aria-hidden
          className={
            member.isPending
              ? "flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-micro font-medium text-muted-foreground"
              : "flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-micro font-medium text-muted-foreground"
          }
        >
          {member.initials}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">
            {displayName}
          </p>
          {subline && (
            <p className="truncate text-xs text-muted-foreground">{subline}</p>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {member.isPending ? (
          <>
            <StatusBadge status="invited" kind="member" />
            <ConfirmDialog
              title="Cancel invitation?"
              description={`The invitation for ${member.email} will be cancelled.`}
              confirmLabel="Cancel invitation"
              variant="destructive"
              onConfirm={handleRemove}
              isPending={isPending}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isPending}
                >
                  Cancel
                </Button>
              }
            />
          </>
        ) : member.isCurrentUser ? (
          <span className="text-xs text-muted-foreground">You</span>
        ) : (
          <ConfirmDialog
            title="Remove member?"
            description={`${member.name || member.email} will lose access to this account.`}
            confirmLabel="Remove member"
            variant="destructive"
            onConfirm={handleRemove}
            isPending={isPending}
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isPending}
              >
                Remove
              </Button>
            }
          />
        )}
      </div>
    </li>
  );
}
