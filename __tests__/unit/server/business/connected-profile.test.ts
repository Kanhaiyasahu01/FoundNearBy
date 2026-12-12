import { hasConnectedListing } from "@/server/business/connected";
import { connectedProfileSchema } from "@/server/business/schemas";

const channel = (over: Partial<{ channel: string; status: string; externalId: string | null }> = {}) => ({
  channel: "GOOGLE_BUSINESS_PROFILE",
  status: "CONNECTED",
  url: null,
  externalId: "google:locations/1",
  ...over,
});

describe("hasConnectedListing", () => {
  it("is true only for a connected Google listing with an id", () => {
    expect(hasConnectedListing({ channels: [channel()] } as never)).toBe(true);
    expect(hasConnectedListing({ channels: [channel({ externalId: null })] } as never)).toBe(false);
    expect(hasConnectedListing({ channels: [channel({ status: "DISCOVERED" })] } as never)).toBe(false);
    expect(hasConnectedListing({ channels: [channel({ channel: "WEBSITE" })] } as never)).toBe(false);
    expect(hasConnectedListing({ channels: [] } as never)).toBe(false);
    expect(hasConnectedListing(null)).toBe(false);
  });
});

describe("connectedProfileSchema: only what FoundNearBy owns", () => {
  const base = { category: "Salon", type: "STOREFRONT", whatsapp: "", email: "", services: ["Haircut"] };

  it("accepts the owner's own fields", () => {
    const parsed = connectedProfileSchema.safeParse({ ...base, whatsapp: "98765 43210", email: "A@B.IN" });
    expect(parsed.success && parsed.data).toMatchObject({ whatsapp: "+919876543210", email: "a@b.in" });
  });

  it("does not read name, description, website, phone, hours or address, even when posted", () => {
    const parsed = connectedProfileSchema.safeParse({
      ...base,
      name: "Forged name",
      description: "x".repeat(900),
      website: "evil.example",
      phone: "1",
      regularHours: "{}",
      address: "Nowhere",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && Object.keys(parsed.data).sort()).toEqual(
      ["category", "email", "services", "type", "whatsapp"]
    );
  });

  it("allows Google's longer and more numerous services, but still needs at least one", () => {
    const many = Array.from({ length: 100 }, (_, i) => `Service ${i}`);
    expect(connectedProfileSchema.safeParse({ ...base, services: many }).success).toBe(true);
    expect(connectedProfileSchema.safeParse({ ...base, services: [...many, "One too many"] }).success).toBe(false);
    expect(connectedProfileSchema.safeParse({ ...base, services: ["y".repeat(140)] }).success).toBe(true);
    expect(connectedProfileSchema.safeParse({ ...base, services: ["y".repeat(141)] }).success).toBe(false);
    expect(connectedProfileSchema.safeParse({ ...base, services: ["  ", ""] }).success).toBe(false);
  });
});
