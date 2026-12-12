/**
 * @jest-environment jsdom
 */
import { render } from "@testing-library/react";
import { Sidebar, SidebarProvider } from "@/components/ui/sidebar";

/** Pretend the browser is `width` px wide, as `useIsMobile` sees it. */
function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  window.matchMedia = ((query: string) => ({
    matches: width < 768,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

function desktopSidebar(container: HTMLElement) {
  return container.querySelector('[data-slot="sidebar"]');
}

describe("Sidebar markup and the viewport", () => {
  it("swaps to the mobile sheet on a phone by default (the shadcn behaviour)", () => {
    setViewport(390);
    const { container } = render(
      <SidebarProvider>
        <Sidebar collapsible="icon">items</Sidebar>
      </SidebarProvider>
    );
    // No desktop element at all: this is what a server-rendered desktop sidebar mismatches against.
    expect(desktopSidebar(container)).toBeNull();
  });

  it("keeps the same markup on a phone and on a desktop when mobileSheet is off", () => {
    setViewport(390);
    const phone = render(
      <SidebarProvider>
        <Sidebar collapsible="icon" mobileSheet={false}>
          items
        </Sidebar>
      </SidebarProvider>
    );
    const phoneHtml = phone.container.innerHTML;
    expect(desktopSidebar(phone.container)).not.toBeNull();
    phone.unmount();

    setViewport(1280);
    const desktop = render(
      <SidebarProvider>
        <Sidebar collapsible="icon" mobileSheet={false}>
          items
        </Sidebar>
      </SidebarProvider>
    );
    expect(desktop.container.innerHTML).toBe(phoneHtml);
  });
});
