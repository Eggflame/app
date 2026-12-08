"use client";

import { ListStyleType, someList, toggleList } from "@platejs/list";
import { KEYS, type TElement } from "platejs";
import {
  useEditorRef,
  useEditorSelector,
  useSelectionFragmentProp,
} from "platejs/react";
import { getBlockType, setBlockType } from "@/components/editor/transforms";
import {
  BoldIcon,
  BulletListIcon,
  DividerIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  NumberedListIcon,
  QuoteIcon,
} from "@/components/icons";
import {
  RedoToolbarButton,
  UndoToolbarButton,
} from "@/components/ui/history-toolbar-button";
import { LinkToolbarButton } from "@/components/ui/link-toolbar-button";
import { TodoListToolbarButton } from "@/components/ui/list-toolbar-button";
import { MarkToolbarButton } from "@/components/ui/mark-toolbar-button";
import { ToolbarButton, ToolbarGroup } from "@/components/ui/toolbar";

import { insertDivider } from "./slash-menu";

function BlockToolbarButton({
  children,
  tooltip,
  type,
}: {
  children: React.ReactNode;
  tooltip: string;
  type: string;
}) {
  const editor = useEditorRef();
  const current = useSelectionFragmentProp({
    defaultValue: KEYS.p,
    getProp: (node) => getBlockType(node as TElement),
  });

  return (
    <ToolbarButton
      pressed={current === type}
      tooltip={tooltip}
      onClick={() => setBlockType(editor, current === type ? KEYS.p : type)}
    >
      {children}
    </ToolbarButton>
  );
}

function ListToolbarButton({
  children,
  listStyleType,
  tooltip,
}: {
  children: React.ReactNode;
  listStyleType: ListStyleType;
  tooltip: string;
}) {
  const editor = useEditorRef();
  const pressed = useEditorSelector(
    (editor) => someList(editor, [listStyleType]),
    [listStyleType],
  );

  return (
    <ToolbarButton
      pressed={pressed}
      tooltip={tooltip}
      onClick={() => toggleList(editor, { listStyleType })}
    >
      {children}
    </ToolbarButton>
  );
}

export function EditorFixedToolbarButtons() {
  const editor = useEditorRef();

  return (
    <div className="flex w-full flex-wrap">
      <ToolbarGroup>
        <UndoToolbarButton />
        <RedoToolbarButton />
      </ToolbarGroup>
      <ToolbarGroup>
        <BlockToolbarButton type="h1" tooltip="Heading 1">
          <Heading1Icon />
        </BlockToolbarButton>
        <BlockToolbarButton type="h2" tooltip="Heading 2">
          <Heading2Icon />
        </BlockToolbarButton>
        <BlockToolbarButton type="h3" tooltip="Heading 3">
          <Heading3Icon />
        </BlockToolbarButton>
      </ToolbarGroup>
      <ToolbarGroup>
        <MarkToolbarButton nodeType={KEYS.bold} tooltip="Bold (⌘+B)">
          <BoldIcon />
        </MarkToolbarButton>
        <MarkToolbarButton nodeType={KEYS.italic} tooltip="Italic (⌘+I)">
          <ItalicIcon />
        </MarkToolbarButton>
      </ToolbarGroup>
      <ToolbarGroup>
        <ListToolbarButton
          listStyleType={ListStyleType.Disc}
          tooltip="Bulleted list"
        >
          <BulletListIcon />
        </ListToolbarButton>
        <ListToolbarButton
          listStyleType={ListStyleType.Decimal}
          tooltip="Numbered list"
        >
          <NumberedListIcon />
        </ListToolbarButton>
        <TodoListToolbarButton />
      </ToolbarGroup>
      <ToolbarGroup>
        <BlockToolbarButton type={KEYS.blockquote} tooltip="Blockquote">
          <QuoteIcon />
        </BlockToolbarButton>
        <ToolbarButton tooltip="Divider" onClick={() => insertDivider(editor)}>
          <DividerIcon />
        </ToolbarButton>
        <LinkToolbarButton />
      </ToolbarGroup>
    </div>
  );
}
