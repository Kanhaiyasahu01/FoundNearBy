import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { prisma } from "@/lib/prisma";
import { promoteAdminIfListed } from "@/server/auth/promote-admin";
import { parseRole } from "@/server/auth/roles";

const googleConfigured =
  Boolean(process.env.AUTH_GOOGLE_ID) && Boolean(process.env.AUTH_GOOGLE_SECRET);

/**
 * Auth.js entrypoint: Prisma adapter, optional Google provider, database
 * sessions, and role hydration for every signed-in request.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [
    ...(googleConfigured
      ? [
          Google({
            clientId: process.env.AUTH_GOOGLE_ID!,
            clientSecret: process.env.AUTH_GOOGLE_SECRET!,
          }),
        ]
      : []),
  ],
  session: {
    strategy: "database",
  },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    // Database sessions: `user` is the Prisma row, so id + role come from the DB.
    session({ session, user }) {
      session.user.id = user.id;
      session.user.role = parseRole(user.role);
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      await promoteAdminIfListed(user);
    },
  },
  trustHost: true,
});
