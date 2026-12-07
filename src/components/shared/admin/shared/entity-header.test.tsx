import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EntityHeader } from "./entity-header";

describe("EntityHeader", () => {
  it("gives the truncated name in full on hover", () => {
    const html = renderToString(<EntityHeader name="Autumn launch" />);

    expect(html).toContain('title="Autumn launch"');
  });
});
