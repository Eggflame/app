import { createSlateEditor } from "platejs";

import { BaseBasicBlocksKit } from "@/components/editor/plugins/basic-blocks-base-kit";
import { BaseBasicMarksKit } from "@/components/editor/plugins/basic-marks-base-kit";
import { BaseLinkKit } from "@/components/editor/plugins/link-base-kit";
import { BaseListKit } from "@/components/editor/plugins/list-base-kit";
import { MarkdownKit } from "@/components/editor/plugins/markdown-kit";
import { deserializeMarkdown } from "@/components/rich-text/codec";
import { EditorStatic } from "@/components/ui/editor-static";

const StaticKit = [
  ...BaseBasicBlocksKit,
  ...BaseBasicMarksKit,
  ...BaseListKit,
  ...BaseLinkKit,
  ...MarkdownKit,
];

export function RichTextContent({
  className,
  markdown,
}: {
  className?: string;
  markdown: string;
}) {
  const editor = createSlateEditor({ plugins: StaticKit });
  const value = deserializeMarkdown(markdown);
  editor.tf.setValue(
    value.length > 0 ? value : [{ children: [{ text: "" }], type: "p" }],
  );

  return <EditorStatic editor={editor} className={className} variant="none" />;
}
