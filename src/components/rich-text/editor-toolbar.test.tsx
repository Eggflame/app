import { Plate, usePlateEditor } from "platejs/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FixedToolbar } from "@/components/ui/fixed-toolbar";
import { EditorFixedToolbarButtons } from "./editor-toolbar";

function Toolbar() {
  const editor = usePlateEditor();
  return (
    <Plate editor={editor}>
      <FixedToolbar>
        <EditorFixedToolbarButtons />
      </FixedToolbar>
    </Plate>
  );
}

describe("EditorFixedToolbarButtons", () => {
  it("wraps its buttons onto a new row instead of scrolling them sideways", () => {
    const html = renderToString(<Toolbar />);
    expect(html.match(/<button/g)?.length).toBeGreaterThan(10);
    expect(html).not.toContain("overflow-x-auto");
    expect(html).toMatch(/class="flex w-full flex-wrap/);
  });
});
