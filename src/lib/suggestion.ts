import { cva } from "class-variance-authority";

export const inlineSuggestionVariants = cva(
  "in-data-[inline-suggestion=insert]:bg-success-tint! in-data-[inline-suggestion=remove]:bg-destructive-tint! in-data-[inline-suggestion=insert]:text-success-text! in-data-[inline-suggestion=remove]:text-destructive-text! data-[inline-suggestion=insert]:bg-success-tint! data-[inline-suggestion=remove]:bg-destructive-tint! data-[inline-suggestion=insert]:text-success-text! data-[inline-suggestion=remove]:text-destructive-text!",
);
