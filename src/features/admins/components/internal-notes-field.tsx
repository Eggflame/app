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
        key={resetKey}
        defaultMarkdown={value}
        onMarkdownChange={onChange}
        className="min-h-24"
      />
    </Field>
  );
}
