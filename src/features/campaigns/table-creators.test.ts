import { describe, expect, it } from "vitest";
import { type TableCreator, uniqueCreators } from "./table-creators";

const creator = (id: string): TableCreator => ({
  id,
  name: id,
  image: null,
  channels: [],
});

describe("uniqueCreators", () => {
  it("lists a creator with two line items once, in line order", () => {
    expect(
      uniqueCreators([creator("b"), creator("a"), null, creator("b")]).map(
        ({ id }) => id,
      ),
    ).toEqual(["b", "a"]);
  });
});
