import type { Prisma, PrismaClient } from "@/generated/prisma/client";

/**
 * The database handle every repository takes. It is always passed in (rule 5): the module never imports the app's own
 * Prisma instance. Only these generated types cross the wall, as type imports (rule 1).
 */
export type LocalIntelDb = PrismaClient;

/** A handle inside a transaction. */
export type LocalIntelTx = Prisma.TransactionClient;

/** Anything a repository can run queries on: the client or an open transaction. */
export type LocalIntelClient = LocalIntelDb | LocalIntelTx;

/** A JSON value Prisma will accept. */
export type Json = Prisma.InputJsonValue;
