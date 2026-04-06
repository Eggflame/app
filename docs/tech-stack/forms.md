# Forms

Forms use **react-hook-form** + **zod** for client validation, **next-safe-action** for type-safe server mutations, and shadcn's custom **Field** components for layout and error display.

## Stack

| Layer | Library | Role |
|-------|---------|------|
| Schema | `zod` | Shared validation (client + server) |
| Form state | `react-hook-form` + `@hookform/resolvers/zod` | Client-side state, validation, dirty tracking |
| Server mutation | `next-safe-action` | Type-safe actions with middleware chain |
| UI | `@/components/ui/field` + shadcn primitives | Layout, labels, error display |

## Schema (`src/features/<feature>/schema.ts`)

Each feature defines its Zod schemas in a `schema.ts` file. Schemas are shared between the form (via `zodResolver`) and the server action (via `inputSchema()`).

```ts
// Simple object
export const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(6),
  rememberMe: z.boolean().default(false),
});

export type LoginInput = z.infer<typeof loginSchema>;

// Nested objects
export const billingInfoSchema = z.object({
  billingAddress: addressSchema,
  taxId: z.string().min(1, "Tax ID is required"),
});

// Cross-field validation with .check()
export const brandSignupSchema = z
  .object({
    password: z.string().min(6),
    confirmPassword: z.string(),
    // ...
  })
  .check((ctx) => {
    if (ctx.value.password !== ctx.value.confirmPassword) {
      ctx.issues.push({
        code: "custom",
        input: ctx.value.confirmPassword,
        message: "Passwords do not match",
        path: ["confirmPassword"],
      });
    }
  });
```

## Server action (`src/features/<feature>/actions.ts`)

Actions use the client chain from `src/lib/safe-action.ts`. Attach the schema with `.inputSchema()` — next-safe-action re-validates on the server automatically.

```ts
import { brandActionClient } from "@/lib/safe-action";
import { billingInfoSchema } from "../schema";

export const saveBillingInfoAction = brandActionClient
  .inputSchema(billingInfoSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { billingAddress, taxId } = parsedInput;
    await updateOrganization(ctx.organization.id, { billingAddress, taxId });
    return { success: true };
  });
```

**Action client hierarchy** (see `src/lib/safe-action.ts`):

`actionClient` → `authActionClient` (session + org) → `brandActionClient` / `creatorActionClient` / `adminActionClient`

Use `ActionError` for controlled error messages shown to the client. Unhandled errors are logged and replaced with a generic message.

## Form component (`src/features/<feature>/components/`)

### Wiring pattern

```tsx
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "next-safe-action/hooks";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

export function BillingInfoStep({ defaultValues }: { defaultValues?: BillingInfoData }) {
  const form = useForm<BillingInfoData>({
    resolver: zodResolver(billingInfoSchema),
    defaultValues: defaultValues ?? { /* ... */ },
  });

  const { executeAsync, isPending } = useAction(saveBillingInfoAction, {
    onSuccess: () => toast.success("Saved!"),
    onError: () => toast.error("Failed to save."),
  });

  const onSubmit = async (data: BillingInfoData) => {
    await executeAsync(data);
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      {/* fields */}
      <Button type="submit" disabled={isPending}>
        {isPending ? <Loader2 className="size-4 animate-spin" /> : "Save"}
      </Button>
    </form>
  );
}
```

Key points:
- `useForm` with `zodResolver` for client validation.
- `useAction` from `next-safe-action/hooks` — use `executeAsync` (not `execute`) so the submit handler can await it.
- `isPending` disables the submit button and shows a spinner.
- `onSuccess` / `onError` callbacks handle toasts, navigation, or stepper advancement.

### Field rendering with `Controller`

Every field uses `Controller` from react-hook-form for explicit control. Do **not** use `register()` — `Controller` gives access to `fieldState` for inline error display.

```tsx
<Controller
  name="billingAddress.city"
  control={form.control}
  render={({ field, fieldState }) => (
    <Field data-invalid={fieldState.invalid}>
      <FieldLabel>City</FieldLabel>
      <Input {...field} placeholder="New York" />
      <FieldError errors={[fieldState.error]} />
    </Field>
  )}
/>
```

For non-native inputs (Select, Textarea, etc.), wire `value` / `onChange` manually:

```tsx
<Controller
  name="niche"
  control={form.control}
  render={({ field, fieldState }) => (
    <Field data-invalid={fieldState.invalid}>
      <FieldLabel>Creative Niche</FieldLabel>
      <Select value={field.value} onValueChange={field.onChange}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Select..." />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o} value={o}>{o}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError errors={[fieldState.error]} />
    </Field>
  )}
/>
```

## Field components (`src/components/ui/field.tsx`)

A composable, slot-based field system. These are **not** the shadcn `<Form>` / `<FormField>` components — they are lighter-weight layout primitives that pair directly with react-hook-form's `Controller`.

| Component | Purpose |
|-----------|---------|
| `Field` | Wrapper div. Accepts `data-invalid` and `orientation` (`vertical` / `horizontal` / `responsive`). |
| `FieldGroup` | Flex column container for a group of fields. Enables `@container/field-group` queries. |
| `FieldSet` / `FieldLegend` | Semantic `<fieldset>` / `<legend>` wrappers. |
| `FieldLabel` | Extends shadcn `Label`. Dims when field is disabled. |
| `FieldDescription` | Muted helper text below a label. |
| `FieldError` | Displays validation errors. Accepts `errors` array, deduplicates messages, renders a list when multiple. |
| `FieldSeparator` | Horizontal rule between field groups, optional centered text. |
| `FieldContent` | Flex column for input + description pairs inside horizontal fields. |
| `FieldTitle` | Non-label title variant for read-only or display fields. |

### Composition

```tsx
<FieldGroup>
  <Field data-invalid={fieldState.invalid}>
    <FieldLabel>Email</FieldLabel>
    <Input {...field} type="email" />
    <FieldError errors={[fieldState.error]} />
  </Field>
</FieldGroup>
```

`data-invalid={true}` on `Field` applies `text-destructive` to the group, which cascades to the label and error text.

## Validation strategy

- **Client**: Zod schema via `zodResolver` validates on submit by default (`mode: "onSubmit"`). Override per-form if needed (`"onChange"`, `"onBlur"`).
- **Server**: Same Zod schema re-validated by next-safe-action's `inputSchema()`. Additional business logic validation (e.g. slug uniqueness) throws `ActionError` in the action handler.
- **Error display**: Field-level errors via `<FieldError>`, action-level errors via `toast.error()` in `onError`.

## Conventions

1. **One schema file per feature** — colocate form and API schemas in `src/features/<feature>/schema.ts`.
2. **Always use `Controller`** — never `register()`. This keeps field rendering consistent and gives access to `fieldState.error`.
3. **Wrap every field** in `<Field>` → `<FieldLabel>` → input → `<FieldError>`.
4. **Use `executeAsync`** (not `execute`) so the submit handler is awaitable.
5. **Disable submit with `isPending`** and show a `Loader2` spinner icon.
6. **Toast for action errors** — `onError: () => toast.error("...")`.
7. **Skip submission when not dirty** — for multi-step forms, check `form.formState.isDirty` before calling the action.
