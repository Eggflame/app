"use client";

import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { Field, FieldLabel } from "@/components/ui/field";

interface InternalNotesFieldProps {
  value: string;
  onChange: (markdown: string) => void;
  resetKey: number;
}

export function InternalNotesField({
  value,
  onChange,
  resetKey,
}: InternalNotesFieldProps) {
  return (
    <Field>
      <FieldLabel>Internal notes</FieldLabel>
      <RichTextEditor
        label="Internal notes"
        key={resetKey}
        defaultMarkdown={value}
        onMarkdownChange={onChange}
        placeholder="Notes for the team. Never shown to brands or creators."
        className="min-h-24"
      />
    </Field>
  );
}
