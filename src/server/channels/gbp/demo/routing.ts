import { GbpUnsupportedError } from "@/server/channels/gbp/errors";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import type { GbpOwnerContext } from "@/server/channels/gbp/types";
import { isDemoOrganization } from "@/server/demo/config";

/** Methods that describe the provider and take no owner. */
const OWNERLESS = new Set(["isConfigured", "capabilities"]);

/**
 * Sends each call to the demo provider for demo workspaces and to the configured provider for everyone else,
 * so one deployment serves reviewers and real businesses. The choice depends only on the workspace id: a demo
 * workspace has no path to Google, whatever its data says.
 */
export function createRoutingProvider(real: GbpProvider | null, demo: GbpProvider): GbpProvider {
  const described = real ?? demo;
  return new Proxy(described, {
    get(_target, property) {
      const value = Reflect.get(described, property);
      if (typeof value !== "function") return value;
      if (OWNERLESS.has(String(property))) return value.bind(described);
      return (owner: GbpOwnerContext, ...rest: unknown[]) => {
        const chosen = isDemoOrganization(owner.organizationId) ? demo : real;
        if (!chosen) return Promise.reject(new GbpUnsupportedError("Google is not set up on this server."));
        const method = Reflect.get(chosen, property) as (...args: unknown[]) => unknown;
        return method.call(chosen, owner, ...rest);
      };
    },
  });
}
