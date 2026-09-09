"use client";

import { RichTextEditor } from "@/components/rich-text/rich-text-editor";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";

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
        key={resetKey}
        defaultMarkdown={value}
        onMarkdownChange={onChange}
        placeholder="Add a note. Only admins see this."
        className="min-h-24"
      />
      <FieldDescription>
        Never shown on invoices, emails, or to the brand or creator.
      </FieldDescription>
    </Field>
  );
}
