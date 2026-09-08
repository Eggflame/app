import { MarkdownPlugin } from "@platejs/markdown";
import {
  createSlateEditor,
  type Descendant,
  ElementApi,
  TextApi,
  type Value,
} from "platejs";

import { BaseBasicBlocksKit } from "@/components/editor/plugins/basic-blocks-base-kit";
import { BaseBasicMarksKit } from "@/components/editor/plugins/basic-marks-base-kit";
import { BaseLinkKit } from "@/components/editor/plugins/link-base-kit";
import { BaseListKit } from "@/components/editor/plugins/list-base-kit";
import { MarkdownKit } from "@/components/editor/plugins/markdown-kit";

const StaticKit = [
  ...BaseBasicBlocksKit,
  ...BaseBasicMarksKit,
  ...BaseListKit,
  ...BaseLinkKit,
  ...MarkdownKit,
];

function emptyValue(): Value {
  return [{ children: [{ text: "" }], type: "p" }];
}

const ZERO_WIDTH_SPACE = /​/g;
const TRAILING_WHITESPACE = /\s+$/;

function trimBlockEnd<T extends Descendant>(node: T): T {
  if (!ElementApi.isElement(node)) return node;
  const children = node.children.map(trimBlockEnd);
  const last = children.at(-1);
  if (last && TextApi.isText(last)) {
    children[children.length - 1] = {
      ...last,
      text: last.text.replace(TRAILING_WHITESPACE, ""),
    };
  }
  return { ...node, children };
}

function createCodecEditor() {
  return createSlateEditor({ plugins: StaticKit });
}

export function deserializeMarkdown(markdown: string): Value {
  const editor = createCodecEditor();
  const value = editor.getApi(MarkdownPlugin).markdown.deserialize(markdown);
  return value.length > 0 ? value : emptyValue();
}

export function serializeToMarkdown(value: Value): string {
  const editor = createCodecEditor();
  editor.tf.setValue(value.length > 0 ? value.map(trimBlockEnd) : emptyValue());
  const markdown = editor.getApi(MarkdownPlugin).markdown.serialize();
  return markdown.replace(ZERO_WIDTH_SPACE, "").trim();
}
