import type { LocalIntelClient } from "./db";

/** A stored base map picture and the credit that goes with it. */
export type StoredBasemap = {
  readonly key: string;
  readonly svg: string;
  readonly attribution: string;
  readonly attributionUrl: string;
};

/** What a screen needs to decide whether a picture exists, without loading the picture. */
export type BasemapCredit = Pick<StoredBasemap, "attribution" | "attributionUrl">;

/** One picture, scoped by app so another app's picture is never returned (rule 4), or null. */
export async function getBasemap(db: LocalIntelClient, appRef: string, key: string): Promise<StoredBasemap | null> {
  const row = await db.localIntelBasemap.findUnique({ where: { appRef_key: { appRef, key } } });
  return row === null ? null : { key: row.key, svg: row.svg, attribution: row.attribution, attributionUrl: row.attributionUrl };
}

/**
 * Stores a picture. Safe to call twice and from two workers at once: the first one wins and the second changes nothing, since the
 * same key always means the same picture.
 */
export async function putBasemap(db: LocalIntelClient, appRef: string, picture: StoredBasemap): Promise<void> {
  await db.localIntelBasemap.createMany({ data: [{ appRef, ...picture }], skipDuplicates: true });
}

/** Which of these keys already have a picture, with their credits, in one query that never loads the pictures. */
export async function listBasemapCredits(db: LocalIntelClient, appRef: string, keys: readonly string[]): Promise<Map<string, BasemapCredit>> {
  if (keys.length === 0) return new Map();
  const rows = await db.localIntelBasemap.findMany({
    where: { appRef, key: { in: [...new Set(keys)] } },
    select: { key: true, attribution: true, attributionUrl: true },
  });
  return new Map(rows.map((row) => [row.key, { attribution: row.attribution, attributionUrl: row.attributionUrl }]));
}
