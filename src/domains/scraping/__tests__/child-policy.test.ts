import { describe, expect, it } from "vitest";
import { parseChildPolicy } from "../parsers/child-policy";

const CHILDREN_SELECT =
  '<select id="select-children" name="children" data-selected="0"></select>';

describe("parseChildPolicy", () => {
  it("reads the age the child rate starts at", () => {
    const html = `${CHILDREN_SELECT}<script>var pageData={"children":{"from":3,"to":12},"property":"EKIES"};</script>`;
    expect(parseChildPolicy(html)).toEqual({ childFrom: 3, kind: "band" });
  });

  it("is adults-only when the form has no children field", () => {
    const html =
      '<small>age: 18+</small><input type="hidden" name="children" value="0"><script>var pageData={"property":"ACROWELL"};</script>';
    expect(parseChildPolicy(html)).toEqual({ kind: "adults-only" });
  });

  it("is unknown when children are taken but the page states no band", () => {
    const html = `${CHILDREN_SELECT}<script>var pageData={"multi":true,"children":"Деца"};</script>`;
    expect(parseChildPolicy(html)).toEqual({ kind: "unknown" });
  });
});
