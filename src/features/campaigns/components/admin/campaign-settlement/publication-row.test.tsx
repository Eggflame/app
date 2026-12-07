import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PublicationRow } from "./publication-row";

vi.mock("./post-url-form", () => ({ PostUrlForm: () => null }));

function render(url: string) {
  return renderToString(
    <PublicationRow
      deliverableId="dlv_1"
      creatorName="Priya"
      publication={{ url, publishedAt: new Date(0), channel: null }}
      channels={[]}
      channelId={null}
      interactive={false}
    />,
  );
}

describe("PublicationRow post link", () => {
  it("links an http(s) post in a new tab", () => {
    const html = render("https://example.com/abc");

    expect(html).toContain('href="https://example.com/abc"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it.each(["javascript:alert(1)", "ftp://example.com/a", "not a url"])(
    "shows %s as plain text",
    (url) => {
      const html = render(url);

      expect(html).not.toContain("<a ");
      expect(html).toContain("View post");
    },
  );
});
