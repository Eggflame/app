"use client";

import { SlashInputPlugin, SlashPlugin } from "@platejs/slash-command/react";
import { KEYS, type TComboboxInputElement } from "platejs";
import type { PlateEditor, PlateElementProps } from "platejs/react";
import { PlateElement } from "platejs/react";
import { setBlockType } from "@/components/editor/transforms";
import {
  BulletListIcon,
  DividerIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  NumberedListIcon,
  ParagraphIcon,
  QuoteIcon,
  TodoListIcon,
} from "@/components/icons";
import {
  InlineCombobox,
  InlineComboboxContent,
  InlineComboboxEmpty,
  InlineComboboxGroup,
  InlineComboboxGroupLabel,
  InlineComboboxInput,
  InlineComboboxItem,
} from "@/components/ui/inline-combobox";

export const insertDivider = (editor: PlateEditor) => {
  editor.tf.withoutNormalizing(() => {
    editor.tf.insertNodes({ children: [{ text: "" }], type: KEYS.hr });
    editor.tf.insertNodes(editor.api.create.block(), { select: true });
  });
};

const items: {
  icon: React.ReactNode;
  label: string;
  value: string;
  keywords?: string[];
}[] = [
  {
    icon: <ParagraphIcon />,
    keywords: ["paragraph"],
    label: "Text",
    value: KEYS.p,
  },
  {
    icon: <Heading1Icon />,
    keywords: ["title", "h1"],
    label: "Heading 1",
    value: "h1",
  },
  { icon: <Heading2Icon />, keywords: ["h2"], label: "Heading 2", value: "h2" },
  { icon: <Heading3Icon />, keywords: ["h3"], label: "Heading 3", value: "h3" },
  {
    icon: <BulletListIcon />,
    keywords: ["unordered", "ul", "-"],
    label: "Bulleted list",
    value: KEYS.ul,
  },
  {
    icon: <NumberedListIcon />,
    keywords: ["ordered", "ol", "1"],
    label: "Numbered list",
    value: KEYS.ol,
  },
  {
    icon: <TodoListIcon />,
    keywords: ["checklist", "task", "checkbox", "todo"],
    label: "To-do list",
    value: KEYS.listTodo,
  },
  {
    icon: <QuoteIcon />,
    keywords: ["citation", "quote", ">"],
    label: "Blockquote",
    value: KEYS.blockquote,
  },
  {
    icon: <DividerIcon />,
    keywords: ["hr", "rule", "line", "separator"],
    label: "Divider",
    value: KEYS.hr,
  },
];

function SlashInputElement(props: PlateElementProps<TComboboxInputElement>) {
  const { editor, element } = props;

  return (
    <PlateElement {...props} as="span">
      <InlineCombobox element={element} trigger="/">
        <InlineComboboxInput />

        <InlineComboboxContent>
          <InlineComboboxEmpty>No results</InlineComboboxEmpty>

          <InlineComboboxGroup>
            <InlineComboboxGroupLabel>Blocks</InlineComboboxGroupLabel>

            {items.map(({ icon, keywords, label, value }) => (
              <InlineComboboxItem
                key={value}
                value={value}
                onClick={() =>
                  value === KEYS.hr
                    ? insertDivider(editor)
                    : setBlockType(editor, value)
                }
                label={label}
                group="Blocks"
                keywords={keywords}
              >
                <div className="mr-2 text-muted-foreground">{icon}</div>
                {label}
              </InlineComboboxItem>
            ))}
          </InlineComboboxGroup>
        </InlineComboboxContent>
      </InlineCombobox>

      {props.children}
    </PlateElement>
  );
}

export const RichTextSlashKit = [
  SlashPlugin,
  SlashInputPlugin.withComponent(SlashInputElement),
];
