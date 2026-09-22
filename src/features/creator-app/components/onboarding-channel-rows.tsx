"use client";

import { Plus, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type Control, type FieldPath, useFieldArray } from "react-hook-form";
import { useMotionTransition } from "@/components/shared/motion";
import { Button } from "@/components/ui/button";
import type { CompleteOnboardingInput } from "@/features/creator-app/onboarding-schema";
import { ChannelInputs } from "@/features/creators/components/admin/channel-rows-editor";

const rowPath = (index: number, key: string) =>
  `channels.${index}.${key}` as FieldPath<CompleteOnboardingInput>;

export function OnboardingChannelRows({
  control,
}: {
  control: Control<CompleteOnboardingInput>;
}) {
  const { fields, append, remove } = useFieldArray({
    control,
    name: "channels",
  });
  const prefersReducedMotion = useReducedMotion();
  const enterTransition = useMotionTransition("enter");
  const exitTransition = useMotionTransition("exit");
  const collapsed = prefersReducedMotion
    ? { opacity: 0 }
    : { opacity: 0, height: 0 };
  const canRemove = fields.length > 1;

  return (
    <div className="flex min-h-[200px] flex-col">
      <AnimatePresence initial={false}>
        {fields.map((row, index) => (
          <motion.div
            key={row.id}
            layout={!prefersReducedMotion}
            initial={collapsed}
            animate={{
              opacity: 1,
              height: "auto",
              transition: enterTransition,
            }}
            exit={{ ...collapsed, transition: exitTransition }}
            className="-mx-1 overflow-hidden"
          >
            <div className="grid grid-cols-[128px_1fr_28px] items-start gap-2 px-1 pt-1 pb-1">
              <ChannelInputs
                control={control}
                rowPath={rowPath}
                index={index}
              />
              {canRemove ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => remove(index)}
                  aria-label="Remove channel"
                  className="mt-1 size-7 text-muted-foreground"
                >
                  <X />
                </Button>
              ) : null}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => append({ platform: "youtube", handle: "", url: "" })}
        className="self-start text-muted-foreground"
      >
        <Plus />
        Add channel
      </Button>
    </div>
  );
}
