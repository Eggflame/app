import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChannelHandleLink } from "./channel-handle-link";

describe("ChannelHandleLink", () => {
  it("separates the platform name from the handle for screen readers", () => {
    const html = renderToString(
      <ChannelHandleLink
        platform="other"
        handle="@priyaraman"
        url="https://example.com"
      />,
    );
    expect(html).toContain(
      '<span class="sr-only">Other </span><span class="truncate">priyaraman</span>',
    );
  });
});
