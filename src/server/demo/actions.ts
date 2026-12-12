"use server";

import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { writeActiveBusinessCookie } from "@/server/business/active-business";
import { emitProfileReady } from "@/server/business/profile-ready";
import { isDemoEnabled } from "@/server/demo/config";
import { createDemoWorkspace, DemoLimitError } from "@/server/demo/workspace";

const SESSION_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * "Try the demo": no password and no Google account. Builds a private demo workspace and signs the visitor
 * into it with an ordinary database session, the same kind a Google sign-in creates.
 */
export async function startDemoAction(): Promise<void> {
  if (!isDemoEnabled()) redirect("/login");

  let demo: { userId: string; businessId: string };
  try {
    demo = await createDemoWorkspace();
  } catch (error) {
    if (!(error instanceof DemoLimitError)) throw error;
    redirect("/login?demo=full");
  }

  const sessionToken = randomUUID();
  const expires = new Date(Date.now() + SESSION_MS);
  await prisma.session.create({ data: { sessionToken, userId: demo.userId, expires } });

  // Auth.js names the cookie by whether the request came over https.
  const secure = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(secure ? "__Secure-authjs.session-token" : "authjs.session-token", sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires,
  });
  await writeActiveBusinessCookie(demo.businessId);
  emitProfileReady(demo.businessId);
  redirect("/dashboard");
}
