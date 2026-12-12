import "server-only";

import {
  GOOGLE_OAUTH_IDENTITY,
  readGoogleOAuthConfig,
} from "@/server/channels/gbp/google/config";
import { DemoGbpProvider } from "@/server/channels/gbp/demo/provider";
import { createRoutingProvider } from "@/server/channels/gbp/demo/routing";
import { prismaDemoStore } from "@/server/channels/gbp/demo/store";
import { isDemoEnabled } from "@/server/demo/config";
import { LocalGbpProvider } from "@/server/channels/gbp/local/provider";
import type {
  GbpOAuthBackend,
  GbpOAuthIdentity,
} from "@/server/channels/gbp/oauth/backend";
import { OAuthGbpProvider } from "@/server/channels/gbp/oauth/provider";
import type { GbpProvider } from "@/server/channels/gbp/provider";
import {
  isSandboxOAuthRequested,
  readSandboxOAuthConfig,
  SANDBOX_OAUTH_IDENTITY,
} from "@/server/channels/gbp/sandbox/oauth-config";
import {
  readSandboxConfig,
  SandboxGbpProvider,
} from "@/server/channels/gbp/sandbox/provider";
import { createPrismaGbpTokenStore } from "@/server/channels/gbp/token-store";

/**
 * Wire one OAuth backend into the shared consent-flow provider. A null backend
 * (incomplete env) yields an unconfigured provider, which the caller turns into
 * "GBP is off". Refresh tokens are stored per provider id, so a sandbox grant
 * can never be used as a Google grant after a cutover.
 */
function createOAuthProvider(
  identity: GbpOAuthIdentity,
  backend: GbpOAuthBackend | null
): GbpProvider {
  return new OAuthGbpProvider(
    identity,
    backend
      ? {
          backend,
          store: createPrismaGbpTokenStore(identity.id, backend.encryptionKey),
        }
      : null
  );
}

/**
 * The sandbox has two credential modes. Setting `GBP_SANDBOX_OAUTH_CLIENT_ID`
 * selects the real consent flow, and an incomplete OAuth config then turns GBP
 * off rather than quietly falling back to the shared token. Without it, the
 * static `GBP_SANDBOX_API_TOKEN` mode is used, but only outside production:
 * that token is one server-wide credential, so every owner would see the same
 * listings. Per-owner consent is the only multi-tenant-safe mode.
 */
function createSandboxProvider(
  env: Record<string, string | undefined>
): GbpProvider {
  if (!isSandboxOAuthRequested(env)) {
    const sharedTokenAllowed = env.NODE_ENV !== "production";
    return new SandboxGbpProvider(sharedTokenAllowed ? readSandboxConfig(env) : null);
  }
  return createOAuthProvider(SANDBOX_OAUTH_IDENTITY, readSandboxOAuthConfig(env));
}

/**
 * Pick the GBP provider from `GBP_PROVIDER` (`local` | `sandbox` | `google`).
 * Fails closed: an unset or unknown value, or a provider that is not fully
 * configured, yields null, and every caller must treat null as "GBP features
 * are off". No provider `if`s belong anywhere else in the app, which is why
 * moving from the sandbox to real Google is an env change only: set
 * `GBP_PROVIDER=google` plus the `GBP_GOOGLE_OAUTH_*` values.
 *
 * `local` is the offline replica of fake data; it is refused when
 * `NODE_ENV=production` so invented businesses can never be offered to real
 * owners.
 *
 * Takes `env` so tests (and a future per-tenant override) do not depend on
 * `process.env`.
 */
export function getGbpProvider(
  env: Record<string, string | undefined> = process.env
): GbpProvider | null {
  if (isDemoEnabled(env)) {
    const real = getConfiguredProvider(env);
    return createRoutingProvider(real, new DemoGbpProvider(prismaDemoStore, real?.id, real?.isSandbox));
  }
  return getConfiguredProvider(env);
}

/** The provider `GBP_PROVIDER` names, or null when it is unset or incomplete. */
function getConfiguredProvider(env: Record<string, string | undefined>): GbpProvider | null {
  const selected = env.GBP_PROVIDER?.trim().toLowerCase();
  let provider: GbpProvider;
  switch (selected) {
    case "local":
      if (env.NODE_ENV === "production") return null;
      provider = new LocalGbpProvider();
      break;
    case "sandbox":
      provider = createSandboxProvider(env);
      break;
    case "google":
      provider = createOAuthProvider(GOOGLE_OAUTH_IDENTITY, readGoogleOAuthConfig(env));
      break;
    default:
      return null;
  }

  return provider.isConfigured() ? provider : null;
}
