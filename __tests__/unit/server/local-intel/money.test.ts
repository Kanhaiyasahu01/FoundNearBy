import { LocalIntelCoreError } from "@/server/local-intel/core/errors";
import { assertMicroUsd, formatMicroUsd, usdToMicroUsd } from "@/server/local-intel/core/money";

describe("usdToMicroUsd", () => {
  it.each([
    [2.5, 2_500_000],
    [0.1, 100_000],
    [0.0006, 600],
    [1.81, 1_810_000],
    [0, 0],
  ])("converts $%s", (usd, micro) => {
    expect(usdToMicroUsd(usd)).toBe(micro);
  });

  it("rounds a fraction of a micro-dollar up, so a cap is never undershot", () => {
    expect(usdToMicroUsd(0.0000005)).toBe(1);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])("refuses %s", (bad) => {
    expect(() => usdToMicroUsd(bad)).toThrow(LocalIntelCoreError);
  });
});

describe("assertMicroUsd", () => {
  it("accepts whole non-negative numbers", () => {
    expect(() => assertMicroUsd(0)).not.toThrow();
    expect(() => assertMicroUsd(600)).not.toThrow();
  });

  it.each([1.5, -1, Number.NaN, 2 ** 60])("refuses %s", (bad) => {
    expect(() => assertMicroUsd(bad)).toThrow(LocalIntelCoreError);
  });
});

describe("formatMicroUsd", () => {
  it.each([
    [0, "$0.00"],
    [1, "$0.000001"],
    [600, "$0.0006"],
    [3_750, "$0.00375"],
    [1_000_000, "$1.00"],
    [1_810_000, "$1.81"],
    [2_500_000, "$2.50"],
    [12_345_678, "$12.345678"],
  ])("formats %s as %s", (micro, text) => {
    expect(formatMicroUsd(micro)).toBe(text);
  });

  it("refuses a float", () => {
    expect(() => formatMicroUsd(0.5)).toThrow(LocalIntelCoreError);
  });
});
