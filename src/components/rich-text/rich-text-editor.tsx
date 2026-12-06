"use client";

import dynamic from "next/dynamic";
import * as React from "react";

import { RICH_TEXT_FRAME_CLASS } from "@/components/rich-text/rich-text-frame";
import { cn } from "@/lib/utils";

import type { PlateRichTextEditor } from "./plate-rich-text-editor";

type RichTextEditorProps = React.ComponentProps<typeof PlateRichTextEditor>;

const PlaceholderPropsContext = React.createContext<RichTextEditorProps | null>(
  null,
);

function RichTextEditorPlaceholder() {
  const props = React.useContext(PlaceholderPropsContext);
  return (
    <div aria-busy="true">
      <div
        className={cn(
          RICH_TEXT_FRAME_CLASS,
          "group/rich-text",
          props?.containerClassName,
        )}
      >
        <div className={cn("min-h-28 px-3 py-2.5", props?.className)} />
      </div>
    </div>
  );
}

const LazyPlateRichTextEditor = dynamic(
  () => import("./plate-rich-text-editor").then((m) => m.PlateRichTextEditor),
  { ssr: false, loading: RichTextEditorPlaceholder },
);

export function RichTextEditor(props: RichTextEditorProps) {
  return (
    <PlaceholderPropsContext.Provider value={props}>
      <LazyPlateRichTextEditor {...props} />
    </PlaceholderPropsContext.Provider>
  );
}
