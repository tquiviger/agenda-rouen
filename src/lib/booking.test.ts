import { describe, expect, it } from "vitest";
import { telHref } from "./booking";

describe("telHref", () => {
  it.each([
    // Real OpenAgenda `registration` phones.
    ["02 35 98 74 78", "tel:0235987478"],
    ["0600000000", "tel:0600000000"],
    // JDS writes its contacts this way.
    ["+33 2 35 72 31 05", "tel:+33235723105"],
    ["+33 (0)2 35 72 31 05", "tel:+33235723105"],
    ["02.35.98.74.78", "tel:0235987478"],
  ])("dials %j as %j", (phone, href) => {
    expect(telHref(phone)).toBe(href);
  });
});
