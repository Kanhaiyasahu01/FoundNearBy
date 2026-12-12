/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  CATEGORY_SEARCH_DEBOUNCE_MS,
  CategorySearch,
} from "@/components/business/category-search";

const searchCategoriesAction = jest.fn();
jest.mock("@/server/actions/category-actions", () => ({
  searchCategoriesAction: (...args: unknown[]) => searchCategoriesAction(...args),
  proposeCategoryChangeAction: jest.fn(),
}));

beforeEach(() => {
  jest.useFakeTimers();
  searchCategoriesAction.mockReset();
});
afterEach(() => jest.useRealTimers());

function type(text: string) {
  fireEvent.change(screen.getByLabelText("Search Google categories"), {
    target: { value: text },
  });
}
async function pause(ms = CATEGORY_SEARCH_DEBOUNCE_MS) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe("CategorySearch (debounced)", () => {
  it("asks for at least two letters and does not search yet", async () => {
    render(<CategorySearch have={[]} canWrite />);
    type("s");
    await pause();
    expect(searchCategoriesAction).not.toHaveBeenCalled();
    expect(screen.getByText(/at least two letters/i)).toBeTruthy();
  });

  it("waits for a pause in typing: many keystrokes make ONE search", async () => {
    searchCategoriesAction.mockResolvedValue({ ok: true, results: [] });
    render(<CategorySearch have={[]} canWrite />);

    type("sa");
    await pause(100);
    type("sal");
    await pause(100);
    type("salon");
    expect(searchCategoriesAction).not.toHaveBeenCalled();
    await pause();

    expect(searchCategoriesAction).toHaveBeenCalledTimes(1);
    expect(searchCategoriesAction).toHaveBeenCalledWith("salon");
  });

  it("lists matches, with Add for new ones and a label for ones already on the listing", async () => {
    searchCategoriesAction.mockResolvedValue({
      ok: true,
      results: [
        { id: "categories/gcid:spa", name: "Spa" },
        { id: "categories/gcid:hair_salon", name: "Hair salon" },
      ],
    });
    render(<CategorySearch have={["categories/gcid:hair_salon"]} canWrite />);
    type("sa");
    await pause();

    expect(screen.getByText("Spa")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Add" })).toHaveLength(1);
    expect(screen.getByText("Already on your Google profile")).toBeTruthy();
  });

  it("says 'no categories match' when the list is empty", async () => {
    searchCategoriesAction.mockResolvedValue({ ok: true, results: [] });
    render(<CategorySearch have={[]} canWrite />);
    type("zzzz");
    await pause();

    expect(screen.getByText(/No categories match/)).toBeTruthy();
    expect(screen.getByText(/zzzz/)).toBeTruthy();
  });

  it("shows the error when the search fails, even if the call throws", async () => {
    searchCategoriesAction.mockRejectedValue(new Error("network"));
    render(<CategorySearch have={[]} canWrite />);
    type("spa");
    await pause();

    expect(screen.getByText(/Something went wrong/)).toBeTruthy();
  });

  it("never shows a slow answer for text that is no longer in the box", async () => {
    let finishFirst: (value: unknown) => void = () => undefined;
    searchCategoriesAction
      .mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)))
      .mockResolvedValueOnce({ ok: true, results: [{ id: "categories/gcid:spa", name: "Spa" }] });
    render(<CategorySearch have={[]} canWrite />);

    type("hair");
    await pause();
    type("spa");
    await pause();
    // The first (stale) search finishes last.
    await act(async () => {
      finishFirst({ ok: true, results: [{ id: "categories/gcid:hair_salon", name: "Hair salon" }] });
    });

    expect(screen.getByText("Spa")).toBeTruthy();
    expect(screen.queryByText("Hair salon")).toBeNull();
  });

  it("offers no Add button on a connection that cannot send changes", async () => {
    searchCategoriesAction.mockResolvedValue({
      ok: true,
      results: [{ id: "categories/gcid:spa", name: "Spa" }],
    });
    render(<CategorySearch have={[]} canWrite={false} />);
    type("spa");
    await pause();

    expect(screen.getByText("Spa")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  });
});
