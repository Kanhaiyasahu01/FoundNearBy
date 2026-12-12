import { GbpUnsupportedError } from "@/server/channels/gbp/errors";
import { LocalGbpProvider } from "@/server/channels/gbp/local/provider";
import { SandboxGbpProvider } from "@/server/channels/gbp/sandbox/provider";

const owner = { organizationId: "org_1" };

describe.each([
  ["local replica", new LocalGbpProvider()],
  [
    "static-token sandbox",
    new SandboxGbpProvider({ baseUrl: "https://api.gbpsandbox.com", apiToken: "t" }),
  ],
])("%s", (_name, provider) => {
  it("has no owner grant, so there is nothing to connect or disconnect", async () => {
    await expect(provider.grantStatus(owner)).resolves.toBe("managed");
    await expect(provider.disconnect(owner)).rejects.toBeInstanceOf(GbpUnsupportedError);
  });
});

describe("local replica writes", () => {
  it("is read-only and says so instead of faking a successful write", async () => {
    await expect(
      new LocalGbpProvider().updateLocation(owner, "locations/2001", { description: "x" })
    ).rejects.toBeInstanceOf(GbpUnsupportedError);
  });
});
