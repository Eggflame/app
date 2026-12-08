import { describe, expect, it } from "vitest";
import { pagesWithoutLoading } from "@/test/loading-screens";
import { sourceFiles } from "@/test/source-files";
import allowlist from "./ui-allowlist.json";

const page = {
  file: "app/admin/things/page.tsx",
  source: "export default function Page() { return <Things />; }",
};

describe("the loading screen rule", () => {
  it("flags a page folder without loading.tsx", () => {
    expect(pagesWithoutLoading([page])).toEqual(["app/admin/things"]);
  });

  it("passes a page folder with one", () => {
    expect(
      pagesWithoutLoading([
        page,
        { file: "app/admin/things/loading.tsx", source: "" },
      ]),
    ).toEqual([]);
  });

  it("flags an arrow page with no return statement", () => {
    expect(
      pagesWithoutLoading([
        { ...page, source: "export default () => <Things />;" },
      ]),
    ).toEqual(["app/admin/things"]);
  });

  it("skips a page that only redirects", () => {
    expect(
      pagesWithoutLoading([
        { ...page, source: 'export default () => { redirect("/admin"); };' },
      ]),
    ).toEqual([]);
  });
});

describe("pages in src/app", () => {
  it("have a loading screen, except the listed ones", () => {
    expect(
      pagesWithoutLoading(sourceFiles(/^app\/.*\.tsx$/)).sort(),
      "Add a loading.tsx with a Skeleton in the shape of the page. When you add one for a listed folder, remove it from src/lib/ui-allowlist.json.",
    ).toEqual(Object.values(allowlist.withoutLoadingScreen).flat().sort());
  });
});
