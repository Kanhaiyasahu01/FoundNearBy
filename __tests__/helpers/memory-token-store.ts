import type { GbpTokenStore } from "@/server/channels/gbp/token-store";

/** In-memory refresh-token store for one organization; `value` is inspectable. */
export function memoryTokenStore(
  initial?: string
): GbpTokenStore & { value: string | null } {
  const store = {
    value: initial ?? null,
    async get() {
      return store.value;
    },
    async save(_organizationId: string, token: string) {
      store.value = token;
    },
    async remove() {
      store.value = null;
    },
  };
  return store;
}
