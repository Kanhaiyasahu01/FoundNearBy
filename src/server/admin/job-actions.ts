"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { retryFailedJob } from "@/server/admin/job-health";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { kickJobs } from "@/server/jobs/kick";

const jobIdSchema = z.string().trim().min(1).max(64);

/** Admin re-queues one dead-lettered job. Authorized on the server; the id is only a lookup key. */
export async function retryFailedJobAction(formData: FormData): Promise<void> {
  await requireRole([UserRole.ADMIN]);
  const id = jobIdSchema.safeParse(formData.get("jobId"));
  if (!id.success) redirect("/admin/jobs");

  if (await retryFailedJob(id.data)) kickJobs();
  revalidatePath("/admin/jobs");
  redirect("/admin/jobs");
}
