"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import * as motion from "motion/react-client";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SpinnerIcon } from "@/components/icons";
import { PageTitle } from "@/components/shared/page-title";
import { TextLink } from "@/components/shared/text-link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { loginAction } from "@/features/auth/actions";
import { cn } from "@/lib/utils";
import { whenSucceeded } from "@/lib/when-succeeded";

const formSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Password required"),
  rememberMe: z.boolean(),
});

export function LoginForm({ className }: React.ComponentProps<"div">) {
  const router = useRouter();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    mode: "onSubmit",
    defaultValues: {
      email: "",
      password: "",
      rememberMe: false,
    },
  });

  const { executeAsync, isPending } = useAction(loginAction, {
    onSuccess: () => {
      router.push("/");
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Something went wrong while logging in");
    },
  });

  async function onSubmit(data: z.infer<typeof formSchema>) {
    await whenSucceeded(executeAsync(data), () =>
      toast.success("Logged in successfully"),
    );
  }

  return (
    <motion.div
      className={cn("flex flex-col gap-6", className)}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
    >
      <Card>
        <CardHeader>
          <PageTitle>Welcome back</PageTitle>
          <CardDescription>
            Enter your email below to login to your account
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <FieldGroup>
              <Controller
                name="email"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="email">Email</FieldLabel>
                    <Input
                      {...field}
                      id="email"
                      type="email"
                      placeholder="m@example.com"
                      required
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
              <Controller
                name="password"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <div className="flex items-center">
                      <FieldLabel htmlFor="password">Password</FieldLabel>
                      <TextLink
                        href="/forgot-password"
                        className="ml-auto text-sm"
                      >
                        Forgot your password?
                      </TextLink>
                    </div>
                    <Input {...field} id="password" type="password" required />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
              <Controller
                name="rememberMe"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    orientation="horizontal"
                    data-invalid={fieldState.invalid}
                  >
                    <Checkbox
                      id="rememberMe"
                      name="rememberMe"
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                    <FieldLabel htmlFor="rememberMe">Remember me</FieldLabel>
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
              <Field>
                <Button type="submit" className="w-full" disabled={isPending}>
                  {isPending ? (
                    <SpinnerIcon className="mr-2 size-4 animate-spin" />
                  ) : null}
                  Login
                </Button>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </motion.div>
  );
}
