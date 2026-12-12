import {
  errorName,
  logExpectedFailure,
  logUnexpectedFailure,
} from "@/lib/safe-log";

describe("safe-log", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("errorName prefers Error.name", () => {
    expect(errorName(new TypeError("boom"))).toBe("TypeError");
    expect(errorName("string")).toBe("UnknownError");
  });

  it("logExpectedFailure uses warn, not error", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    logExpectedFailure("gbp performance read failed", new Error("denied"));
    expect(warn).toHaveBeenCalledWith("gbp performance read failed", {
      error: "Error",
    });
    expect(error).not.toHaveBeenCalled();
  });

  it("logUnexpectedFailure uses error", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    logUnexpectedFailure("route.error", new RangeError("x"), { route: "/x" });
    expect(error).toHaveBeenCalledWith("route.error", {
      error: "RangeError",
      route: "/x",
    });
  });
});
