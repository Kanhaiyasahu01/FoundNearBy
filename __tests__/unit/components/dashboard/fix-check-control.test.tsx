/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { FixCheckControl } from "@/components/dashboard/fix-check-control";

// The button posts to a server action; keep server code out of this component test.
jest.mock("@/server/optimization/fix-check-actions", () => ({ markFixDoneAction: jest.fn() }));

const google = { id: "hours", external: true, fixKind: "edit_on_google" as const };

describe("FixCheckControl", () => {
  it("offers 'I've done this' and says why the check is later", () => {
    render(<FixCheckControl task={google} returnTo="/dashboard" />);
    expect(screen.getByRole("button", { name: /I've done this/ })).toBeInTheDocument();
    expect(screen.getByText(/Google can take about 10 minutes to show a change, so we check a little later/)).toBeInTheDocument();
  });

  it("sends the fix id and the page to come back to", () => {
    const { container } = render(<FixCheckControl task={google} returnTo="/tools/score" />);
    expect((container.querySelector("input[name=ruleId]") as HTMLInputElement).value).toBe("hours");
    expect((container.querySelector("input[name=returnTo]") as HTMLInputElement).value).toBe("/tools/score");
  });

  it("says when it will check, with no button, while waiting", () => {
    render(<FixCheckControl task={google} returnTo="/dashboard" state={{ kind: "checking", checkAt: "2026-11-26T05:12:00.000Z", due: false }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Thanks. We will check around 10:42.");
    expect(screen.getByRole("status")).toHaveTextContent("This disappears once Google shows it");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says 'checking now' once it is due but has not finished", () => {
    render(<FixCheckControl task={google} returnTo="/dashboard" state={{ kind: "checking", checkAt: "2026-11-26T05:12:00.000Z", due: true }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking now.");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says plainly that Google still shows the problem, and offers to check again", () => {
    render(<FixCheckControl task={google} returnTo="/dashboard" state={{ kind: "still_failing", checkedAt: "2026-11-26T05:20:00.000Z" }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Google still shows this (checked at 10:50)");
    expect(screen.getByRole("button", { name: /I've changed it, check again/ })).toBeInTheDocument();
  });

  it("renders nothing for a fix that is not made on Google", () => {
    expect(render(<FixCheckControl task={{ id: "services", external: false, fixKind: "add_services" }} returnTo="/dashboard" />).container).toBeEmptyDOMElement();
    expect(render(<FixCheckControl task={{ id: "verified", external: true, fixKind: "verify_on_google" }} returnTo="/dashboard" />).container).toBeEmptyDOMElement();
  });
});
