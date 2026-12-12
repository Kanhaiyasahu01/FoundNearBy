/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";

const setTheme = jest.fn();

jest.mock("next-themes", () => ({
  useTheme: () => ({
    theme: "system",
    setTheme,
    resolvedTheme: "light",
  }),
}));

import { ThemeToggle } from "@/components/theme/theme-toggle";

describe("ThemeToggle", () => {
  beforeEach(() => {
    setTheme.mockClear();
  });

  it("shows System / Light / Dark in the segmented Account control", () => {
    render(<ThemeToggle variant="segmented" />);

    expect(screen.getByRole("group", { name: "Appearance" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(setTheme).toHaveBeenCalledWith("dark");
  });

  it("swaps to the other of light and dark from the compact header control, so every tap is visible", () => {
    render(<ThemeToggle />);

    fireEvent.click(screen.getByRole("button", { name: "Change appearance" }));
    expect(setTheme).toHaveBeenCalledWith("dark");
  });
});
