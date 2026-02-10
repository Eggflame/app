"use client";

import { resendInvitationAction, verifyOtpAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { cn } from "@/lib/utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, RefreshCwIcon } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

const formSchema = z.object({
  email: z.email("Enter a valid email address"),
  otp: z.string().length(6, "OTP must be 6 digits"),
});

type Props = {
  email?: string;
  otp?: string;
} & React.ComponentProps<"form">;

export function VerifyOtpForm({ className, email, otp, ...props }: Props) {
  const router = useRouter();

  const { execute, isPending } = useAction(verifyOtpAction, {
    onSuccess: ({ data }) => {
      toast.success("Signed in successfully");
      const user = data?.user as { onboardingComplete?: boolean } | undefined;

      if (!user?.onboardingComplete) {
        router.push("/onboarding/user");
      } else {
        router.push("/dashboard");
      }
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Invalid OTP");
    },
  });

  const { execute: executeResend, isPending: isResendPending } = useAction(
    resendInvitationAction,
    {
      onSuccess: () => {
        toast.success("Invitation code resent");
      },
      onError: ({ error }) => {
        toast.error(error.serverError || "Failed to resend invitation");
      },
    },
  );

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    mode: "onSubmit",
    defaultValues: {
      email,
      otp,
    },
  });

  useEffect(() => {
    if (email && otp) {
      execute({ email, otp });
    }
  }, [email, otp, execute]);

  function onSubmit(data: z.infer<typeof formSchema>) {
    execute(data);
  }

  const handleResend = () => {
    if (email) {
      executeResend({ email });
    } else {
      const formEmail = form.getValues("email");
      if (formEmail) {
        executeResend({ email: formEmail });
      } else {
        toast.error("Please enter your email address first");
      }
    }
  };

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      className={cn("flex flex-col gap-6", className)}
      {...props}
    >
      <FieldGroup>
        <div className="flex flex-col items-center gap-1 text-center">
          <h1 className="text-2xl font-bold">Verify your email</h1>
          <p className="text-muted-foreground text-sm text-balance">
            Enter the 6-digit code sent to your email
          </p>
        </div>
        {!email && (
          <Controller
            name="email"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  placeholder="Enter your email"
                  {...field}
                />
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />
        )}
        <Controller
          name="otp"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <Field>
                <div className="flex items-center justify-between">
                  <FieldLabel htmlFor="otp-verification">
                    Verification code
                  </FieldLabel>
                  <Button
                    variant="outline"
                    size="xs"
                    type="button"
                    onClick={handleResend}
                    disabled={isResendPending}
                  >
                    {isResendPending ? (
                      <Loader2 className="animate-spin mr-1 size-3" />
                    ) : (
                      <RefreshCwIcon className="mr-1 size-3" />
                    )}
                    Resend Code
                  </Button>
                </div>
                <InputOTP
                  maxLength={6}
                  id="otp-verification"
                  required
                  {...field}
                >
                  <InputOTPGroup className="*:data-[slot=input-otp-slot]:h-12 *:data-[slot=input-otp-slot]:w-11 *:data-[slot=input-otp-slot]:text-xl">
                    <InputOTPSlot index={0} />
                    <InputOTPSlot index={1} />
                    <InputOTPSlot index={2} />
                  </InputOTPGroup>
                  <InputOTPSeparator className="mx-2" />
                  <InputOTPGroup className="*:data-[slot=input-otp-slot]:h-12 *:data-[slot=input-otp-slot]:w-11 *:data-[slot=input-otp-slot]:text-xl">
                    <InputOTPSlot index={3} />
                    <InputOTPSlot index={4} />
                    <InputOTPSlot index={5} />
                  </InputOTPGroup>
                </InputOTP>
                <FieldDescription>
                  Enter the 6-digit code sent to your email address.
                </FieldDescription>
              </Field>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Field>
          <Button type="submit" disabled={isPending}>
            {isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : null}
            Verify
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
}
