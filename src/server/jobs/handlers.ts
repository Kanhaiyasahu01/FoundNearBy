import "server-only";

import { runVisibilityAuditJob, AUDIT_RUN_JOB } from "@/server/audit/job";
import {
  GBP_APPLY_JOB,
  GBP_DETECT_JOB,
  GBP_VERIFY_JOB,
  handleGbpApply,
  handleGbpDetect,
  handleGbpVerify,
} from "@/server/actions/gbp-jobs";
import { IMAGES_RELEASE_JOB, handleImagesRelease } from "@/server/images/release-job";
import { LOCAL_INTEL_BASEMAP_JOB, handleLocalIntelBasemap } from "@/server/local-intel-app/basemap-job";
import { LOCAL_INTEL_SCAN_STEP_JOB, handleLocalIntelScanStep } from "@/server/local-intel-app/jobs";
import {
  GBP_MEDIA_APPLY_JOB,
  GBP_MEDIA_VERIFY_JOB,
  handleGbpMediaApply,
  handleGbpMediaVerify,
} from "@/server/media/jobs";
import {
  GBP_PLACE_ACTION_APPLY_JOB,
  GBP_PLACE_ACTION_VERIFY_JOB,
  handleGbpPlaceActionApply,
  handleGbpPlaceActionVerify,
} from "@/server/placeactions/jobs";
import { POST_AUTOPILOT_JOB, handlePostAutopilot } from "@/server/posts/autopilot-job";
import {
  GBP_POST_DRAFT_JOB,
  handleGbpPostDraft,
} from "@/server/posts/draft-job";
import {
  GBP_POST_APPLY_JOB,
  GBP_POST_VERIFY_JOB,
  handleGbpPostApply,
  handleGbpPostVerify,
} from "@/server/posts/jobs";
import {
  GBP_REVIEW_APPLY_JOB,
  GBP_REVIEW_DELETE_JOB,
  GBP_REVIEW_VERIFY_JOB,
  GBP_REVIEWS_SYNC_JOB,
  handleGbpReviewApply,
  handleGbpReviewDelete,
  handleGbpReviewVerify,
  handleGbpReviewsSync,
} from "@/server/reputation/jobs";
import {
  PILOT_DAILY_JOB,
  handlePilotDaily,
} from "@/server/pilot/daily-job";
import {
  WEBSITE_BUILD_APPLY_JOB,
  WEBSITE_PROPOSE_JOB,
  handleWebsiteBuildApply,
  handleWebsitePropose,
} from "@/server/website/jobs";
import type { Lane } from "@/server/jobs/lanes";
import type { JobHandlers } from "@/server/jobs/types";

/**
 * Every job type the app can run. A new background capability = one handler
 * here plus the module that enqueues it; the runner knows nothing else.
 */
export const jobHandlers: JobHandlers = {
  [AUDIT_RUN_JOB]: runVisibilityAuditJob,
  [GBP_DETECT_JOB]: handleGbpDetect,
  [GBP_APPLY_JOB]: handleGbpApply,
  [GBP_VERIFY_JOB]: handleGbpVerify,
  [GBP_REVIEWS_SYNC_JOB]: handleGbpReviewsSync,
  [GBP_REVIEW_APPLY_JOB]: handleGbpReviewApply,
  [GBP_REVIEW_VERIFY_JOB]: handleGbpReviewVerify,
  [GBP_REVIEW_DELETE_JOB]: handleGbpReviewDelete,
  [GBP_POST_DRAFT_JOB]: handleGbpPostDraft,
  [POST_AUTOPILOT_JOB]: handlePostAutopilot,
  [GBP_POST_APPLY_JOB]: handleGbpPostApply,
  [GBP_POST_VERIFY_JOB]: handleGbpPostVerify,
  [GBP_MEDIA_APPLY_JOB]: handleGbpMediaApply,
  [GBP_MEDIA_VERIFY_JOB]: handleGbpMediaVerify,
  [GBP_PLACE_ACTION_APPLY_JOB]: handleGbpPlaceActionApply,
  [GBP_PLACE_ACTION_VERIFY_JOB]: handleGbpPlaceActionVerify,
  [IMAGES_RELEASE_JOB]: handleImagesRelease,
  [PILOT_DAILY_JOB]: handlePilotDaily,
  [WEBSITE_PROPOSE_JOB]: handleWebsitePropose,
  [WEBSITE_BUILD_APPLY_JOB]: handleWebsiteBuildApply,
  [LOCAL_INTEL_SCAN_STEP_JOB]: handleLocalIntelScanStep,
  [LOCAL_INTEL_BASEMAP_JOB]: handleLocalIntelBasemap,
};

/**
 * Which lane runs each job type. A type missing here is never claimed (it stays
 * queued), which is the safe outcome while an older worker meets a newer job
 * during a rolling deploy. Short calls are `quick`; anything that can run for
 * minutes (website generation, crawls) must be `heavy` so it never runs inside
 * a web request or blocks quick jobs.
 */
export const jobLanes: Readonly<Record<string, Lane>> = {
  [AUDIT_RUN_JOB]: "quick",
  [GBP_DETECT_JOB]: "quick",
  [GBP_APPLY_JOB]: "quick",
  [GBP_VERIFY_JOB]: "quick",
  [GBP_REVIEWS_SYNC_JOB]: "quick",
  [GBP_REVIEW_APPLY_JOB]: "quick",
  [GBP_REVIEW_VERIFY_JOB]: "quick",
  [GBP_REVIEW_DELETE_JOB]: "quick",
  [GBP_POST_DRAFT_JOB]: "quick",
  [POST_AUTOPILOT_JOB]: "quick",
  [GBP_POST_APPLY_JOB]: "quick",
  [GBP_POST_VERIFY_JOB]: "quick",
  [GBP_MEDIA_APPLY_JOB]: "quick",
  [GBP_MEDIA_VERIFY_JOB]: "quick",
  [GBP_PLACE_ACTION_APPLY_JOB]: "quick",
  [GBP_PLACE_ACTION_VERIFY_JOB]: "quick",
  [IMAGES_RELEASE_JOB]: "quick",
  [PILOT_DAILY_JOB]: "quick",
  [WEBSITE_PROPOSE_JOB]: "quick",
  // One short step of a Maps ranking scan (submit, collect, close); polling rounds are separate jobs.
  [LOCAL_INTEL_SCAN_STEP_JOB]: "quick",
  // Drawing one base map picture: a few small reads of the map file and one write, with a 45 second limit.
  [LOCAL_INTEL_BASEMAP_JOB]: "quick",
  // Website generation can run for minutes: heavy lane, only the worker runs it.
  [WEBSITE_BUILD_APPLY_JOB]: "heavy",
};
