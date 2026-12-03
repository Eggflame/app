"use client";

import { useTheme } from "next-themes";
import { useId, useSyncExternalStore } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const subscribe = () => () => {};

export function AppearanceSettings() {
  const id = useId();
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return (
    <Field className="max-w-sm">
      <FieldLabel htmlFor={id}>Theme</FieldLabel>
      <Select
        value={mounted ? (theme ?? "system") : undefined}
        onValueChange={setTheme}
        disabled={!mounted}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder="Theme" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="light">Light</SelectItem>
          <SelectItem value="dark">Dark</SelectItem>
          <SelectItem value="system">System</SelectItem>
        </SelectContent>
      </Select>
    </Field>
  );
}
