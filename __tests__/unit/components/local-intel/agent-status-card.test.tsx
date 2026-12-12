/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { AgentStatusCard } from "@/components/local-intel/agent-status-card";

describe("AgentStatusCard (what an owner sees in production before results)", () => {
  it("asks for the one thing the owner must do, and nothing else, when Google is not connected", () => {
    render(<AgentStatusCard needsGoogle agentScans />);
    expect(screen.getByRole("link", { name: "Connect Google" }).getAttribute("href")).toBe("/tools/connect");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says the agent does everything by itself, with no button, form or setting", () => {
    render(<AgentStatusCard needsGoogle={false} agentScans />);
    expect(screen.getByText(/It reads your Google profile/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says honestly that it is not switched on yet rather than promising a scan", () => {
    render(<AgentStatusCard needsGoogle={false} agentScans={false} />);
    expect(screen.getByText("Map ranking is not switched on for your account yet.")).toBeTruthy();
  });

  it("never mentions money, limits or budgets to the owner", () => {
    const { container } = render(<AgentStatusCard needsGoogle={false} agentScans />);
    expect(container.textContent).not.toMatch(/\$|cost|budget|limit|credit|balance/i);
  });
});
