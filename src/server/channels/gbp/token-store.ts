import "server-only";

import { decryptSecret, encryptSecret } from "@/lib/secret-box";
import type { GbpProviderId } from "@/server/channels/gbp/types";

/**
 * Where an organization's OAuth refresh token lives between requests. Providers
 * depend on this narrow contract, not on Prisma, so tests use memory and a
 * future store (a secrets manager) can replace the table.
 */
export type GbpTokenStore = {
  /** The organization's refresh token, or null if never connected or unreadable. */
  get(organizationId: string): Promise<string | null>;
  /** Insert or replace the organization's refresh token. */
  save(
    organizationId: string,
    refreshToken: string,
    scope: string | null
  ): Promise<void>;
  /** Forget the grant (revoked, expired or disconnected). Idempotent. */
  remove(organizationId: string): Promise<void>;
};

/**
 * Postgres-backed store over `GbpConnection`. The refresh token is encrypted
 * with AES-256-GCM before it touches the database and is never logged. Prisma
 * is imported lazily so modules that only *select* a provider (the factory,
 * and its tests) do not need `DATABASE_URL` at import time.
 */
export function createPrismaGbpTokenStore(
  provider: GbpProviderId,
  key: Buffer
): GbpTokenStore {
  const loadPrisma = async () => (await import("@/lib/prisma")).prisma;

  return {
    async get(organizationId) {
      const prisma = await loadPrisma();
      const row = await prisma.gbpConnection.findUnique({
        where: { organizationId_provider: { organizationId, provider } },
        select: { refreshTokenCipher: true },
      });
      // A row we cannot decrypt (rotated key, corruption) reads as "not connected".
      return row ? decryptSecret(row.refreshTokenCipher, key) : null;
    },

    async save(organizationId, refreshToken, scope) {
      const prisma = await loadPrisma();
      const refreshTokenCipher = encryptSecret(refreshToken, key);
      await prisma.gbpConnection.upsert({
        where: { organizationId_provider: { organizationId, provider } },
        create: { organizationId, provider, refreshTokenCipher, scope },
        update: { refreshTokenCipher, scope },
        select: { id: true },
      });
    },

    async remove(organizationId) {
      const prisma = await loadPrisma();
      await prisma.gbpConnection.deleteMany({
        where: { organizationId, provider },
      });
    },
  };
}
