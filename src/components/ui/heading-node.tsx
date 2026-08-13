"use client";

import { cva, type VariantProps } from "class-variance-authority";

import type { PlateElementProps } from "platejs/react";
import { PlateElement } from "platejs/react";

const headingVariants = cva(
  "relative mb-1 first:mt-0 data-[nav-target=true]:rounded-md data-[nav-target=true]:bg-(--color-highlight)",
  {
    variants: {
      // Sizes stay below the 18px page title so rich text never outranks the page chrome.
      variant: {
        h1: "mt-[1.6em] pb-1 font-bold font-heading text-base",
        h2: "mt-[1.4em] pb-px font-heading font-semibold text-base tracking-tight",
        h3: "mt-[1em] pb-px font-heading font-semibold text-sm tracking-tight",
        h4: "mt-[0.75em] font-heading font-semibold text-sm tracking-tight",
        h5: "mt-[0.75em] font-semibold text-sm tracking-tight",
        h6: "mt-[0.75em] font-semibold text-sm tracking-tight",
      },
    },
  },
);

export function HeadingElement({
  variant = "h1",
  ...props
}: PlateElementProps & VariantProps<typeof headingVariants>) {
  return (
    <PlateElement
      as={variant ?? "h1"}
      className={headingVariants({ variant })}
      {...props}
    >
      {props.children}
    </PlateElement>
  );
}

export function H1Element(props: PlateElementProps) {
  return <HeadingElement variant="h1" {...props} />;
}

export function H2Element(props: PlateElementProps) {
  return <HeadingElement variant="h2" {...props} />;
}

export function H3Element(props: PlateElementProps) {
  return <HeadingElement variant="h3" {...props} />;
}

export function H4Element(props: PlateElementProps) {
  return <HeadingElement variant="h4" {...props} />;
}

export function H5Element(props: PlateElementProps) {
  return <HeadingElement variant="h5" {...props} />;
}

export function H6Element(props: PlateElementProps) {
  return <HeadingElement variant="h6" {...props} />;
}
