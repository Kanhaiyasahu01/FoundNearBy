/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { ServicesChecklist } from "@/components/actions/services-checklist";

// The "draft descriptions" button posts to a server action; keep server code out of this component test.
jest.mock("@/server/actions/service-draft-actions", () => ({ draftServiceDescriptionsAction: jest.fn() }));

const googleList = JSON.stringify({
  add: [
    { name: "Delivery", source: "google_list", evidence: "deliver medicines to nearby villages" },
    { name: "Vaccinations", source: "google_list" },
    { name: "Diabetes consultation", source: "google_list" },
  ],
});

const ownServices = JSON.stringify({ add: [{ name: "Haircut" }, { name: "Facial" }] });

describe("ServicesChecklist", () => {
  it("for Google's list, ticks ONLY the service the owner's own words back, and shows the quote", () => {
    render(<ServicesChecklist value={googleList} />);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((box) => box.checked)).toEqual([true, false, false]);
    expect(screen.getByText(/From your profile:/)).toHaveTextContent("deliver medicines to nearby villages");
    // Only the backed one carries a quote.
    expect(screen.getAllByText(/From your profile:/)).toHaveLength(1);
  });

  it("shows the ticks the owner had before asking for descriptions, not the start ticks", () => {
    render(<ServicesChecklist value={googleList} ticked={new Set([1, 2])} />);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((box) => box.checked)).toEqual([false, true, true]);
  });

  it("offers descriptions for the ticked services only, and says unticked ones are not sent", () => {
    render(<ServicesChecklist value={googleList} canDraft />);
    expect(screen.getByRole("button", { name: /Write descriptions for the ticked services with AI/ })).toBeInTheDocument();
    expect(screen.getByText(/Services you leave unticked are not sent to Google and get no AI text/)).toBeInTheDocument();
  });

  it("tells the owner to tick only what the business really offers and to skip duplicates", () => {
    render(<ServicesChecklist value={googleList} />);
    expect(screen.getByText(/Tick only the services your business really offers/)).toBeInTheDocument();
    expect(screen.getByText(/Skip any you already list under another name/)).toBeInTheDocument();
    expect(screen.getByText("Services Google lists for your category")).toBeInTheDocument();
  });

  it("still ticks the owner's own services to start, as before", () => {
    render(<ServicesChecklist value={ownServices} />);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((box) => box.checked)).toEqual([true, true]);
    expect(screen.getByText("Services we will add to Google")).toBeInTheDocument();
    expect(screen.queryByText(/From your profile:/)).toBeNull();
  });

  it("says so when the services cannot be read", () => {
    render(<ServicesChecklist value="not json" />);
    expect(screen.getByText(/could not be read/)).toBeInTheDocument();
  });
});
