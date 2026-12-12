import { z } from "zod";

/**
 * Zod schemas for the Google-shaped GBP REST responses. The sandbox replicates
 * these byte-for-byte, so ONE set of schemas validates both backends. Unknown
 * fields are dropped; only the fields FoundNearBy reads are declared, all
 * optional, because Google omits empty fields.
 */

// Resource names are interpolated into request paths, so only well-formed ids
// from the remote API are accepted (no path injection from a bad response).
const ACCOUNT_NAME = /^accounts\/[\w-]+$/;
const LOCATION_NAME = /^(?:accounts\/[\w-]+\/)?locations\/[\w-]+$/;

const wireAccount = z.object({
  name: z.string().regex(ACCOUNT_NAME),
  type: z.string().optional(),
});

/** `accounts.list` page. */
export const accountsPageSchema = z.object({
  accounts: z.array(wireAccount).optional(),
  nextPageToken: z.string().optional(),
});

/** A Google category: `name` is its id (`categories/gcid:...`). */
const wireCategorySchema = z.object({
  name: z.string().optional(),
  displayName: z.string().optional(),
  /** Services Google predefines for this category. */
  serviceTypes: z
    .array(
      z.object({
        serviceTypeId: z.string().optional(),
        displayName: z.string().optional(),
      })
    )
    .optional(),
});

const wireLocation = z.object({
  name: z.string().regex(LOCATION_NAME),
  title: z.string().optional(),
  storefrontAddress: z
    .object({
      addressLines: z.array(z.string()).optional(),
      locality: z.string().optional(),
      administrativeArea: z.string().optional(),
      postalCode: z.string().optional(),
      /** CLDR region code of the address (for example "IN", "US"). */
      regionCode: z.string().optional(),
    })
    .optional(),
  /** The listing's coordinates. Google returns them only for some listings, so they are optional. */
  latlng: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
  /** The listing's primary language (for example "en", "hi"). */
  languageCode: z.string().optional(),
  phoneNumbers: z
    .object({
      primaryPhone: z.string().optional(),
      additionalPhones: z.array(z.string()).optional(),
    })
    .optional(),
  websiteUri: z.string().optional(),
  categories: z
    .object({
      primaryCategory: wireCategorySchema.optional(),
      additionalCategories: z.array(wireCategorySchema).optional(),
    })
    .optional(),
  profile: z.object({ description: z.string().optional() }).optional(),
  regularHours: z
    .object({
      periods: z
        .array(
          z.object({
            openDay: z.string().optional(),
            closeDay: z.string().optional(),
            openTime: z
              .union([
                z.string(),
                z.object({
                  hours: z.number().optional(),
                  minutes: z.number().optional(),
                }),
              ])
              .optional(),
            closeTime: z
              .union([
                z.string(),
                z.object({
                  hours: z.number().optional(),
                  minutes: z.number().optional(),
                }),
              ])
              .optional(),
          })
        )
        .optional(),
    })
    .optional(),
  serviceArea: z
    .object({
      places: z
        .object({
          placeInfos: z
            .array(z.object({ placeName: z.string().optional() }))
            .optional(),
        })
        .optional(),
    })
    .optional(),
  serviceItems: z
    .array(
      z.object({
        freeFormServiceItem: z
          .object({
            category: z.string().optional(),
            label: z
              .object({
                displayName: z.string().optional(),
                description: z.string().optional(),
                languageCode: z.string().optional(),
              })
              .optional(),
          })
          .optional(),
        structuredServiceItem: z
          .object({
            serviceTypeId: z.string().optional(),
            description: z.string().optional(),
          })
          .optional(),
        price: z.record(z.string(), z.unknown()).optional(),
      })
    )
    .optional(),
  metadata: z
    .object({
      hasVoiceOfMerchant: z.boolean().optional(),
      /** True when Google users or other sources changed something the owner has not reviewed. */
      hasGoogleUpdated: z.boolean().optional(),
      canModifyServiceList: z.boolean().optional(),
      placeId: z.string().min(1).max(256).optional(),
    })
    .optional(),
});

/** One location as returned by `accounts.locations.list`. */
export type WireLocation = z.infer<typeof wireLocation>;

/**
 * `locations.getGoogleUpdated`: what Google users or other sources changed that the owner has
 * not reviewed. `diffMask` is a comma-separated list of the fields that differ (found on the
 * real account: `metadata,serviceItems`); `location` carries those fields' published values.
 */
export const googleUpdatedSchema = z.object({
  location: wireLocation.pick({ serviceItems: true }).optional(),
  diffMask: z.string().optional(),
});

/**
 * Verifications API `locations.getVoiceOfMerchantState`. Google leaves a false boolean out, and
 * at most one of the four reason objects is present (an empty object still counts as present).
 */
export const voiceOfMerchantStateSchema = z.object({
  hasVoiceOfMerchant: z.boolean().optional(),
  hasBusinessAuthority: z.boolean().optional(),
  waitForVoiceOfMerchant: z.object({}).passthrough().optional(),
  verify: z.object({ hasPendingVerification: z.boolean().optional() }).passthrough().optional(),
  resolveOwnershipConflict: z.object({}).passthrough().optional(),
  complyWithGuidelines: z
    .object({ recommendationReason: z.string().optional() })
    .passthrough()
    .optional(),
});

/** `accounts.locations.list` page. */
export const locationsPageSchema = z.object({
  locations: z.array(wireLocation).optional(),
  nextPageToken: z.string().optional(),
});

/** `google.rpc.Status` error envelope; only the human message is read. */
export const rpcErrorSchema = z.object({
  error: z.object({ message: z.string().optional() }).optional(),
});

/**
 * `locations.patch` response. Google returns the updated Location; we only
 * need proof it answered about the location we asked for, and we never trust it
 * as verification (callers read the location back).
 */
export const locationAckSchema = z.object({
  name: z.string().regex(LOCATION_NAME),
});

const REVIEW_NAME =
  /^accounts\/[\w-]+\/locations\/[\w-]+\/reviews\/[\w-]+$/;

const wireStarRating = z.enum(["ONE", "TWO", "THREE", "FOUR", "FIVE"]);

const wireReview = z.object({
  name: z.string().regex(REVIEW_NAME),
  reviewId: z.string().optional(),
  starRating: wireStarRating.optional(),
  comment: z.string().optional(),
  createTime: z.string().optional(),
  updateTime: z.string().optional(),
  reviewer: z
    .object({
      displayName: z.string().optional(),
      isAnonymous: z.boolean().optional(),
    })
    .optional(),
  reviewReply: z
    .object({
      comment: z.string().optional(),
      updateTime: z.string().optional(),
    })
    .optional(),
});

/** One review as returned by My Business v4 `reviews.list`. */
export type WireReview = z.infer<typeof wireReview>;

/** `accounts.locations.reviews.list` page (pageSize max 50 on Google/sandbox). */
export const reviewsPageSchema = z.object({
  reviews: z.array(wireReview).optional(),
  averageRating: z.number().optional(),
  totalReviewCount: z.number().optional(),
  nextPageToken: z.string().optional(),
});

/** `reviews.updateReply` response — acceptance only, not verification. */
export const reviewReplyAckSchema = z.object({
  comment: z.string().optional(),
  updateTime: z.string().optional(),
});

/** DELETE /reply may return {} or an empty body (parsed as null). */
export const deleteReviewReplyAckSchema = z
  .union([reviewReplyAckSchema, z.null()])
  .transform(() => ({} as Record<string, never>));

const wireDatedValue = z.object({
  date: z
    .object({
      year: z.number().optional(),
      month: z.number().optional(),
      day: z.number().optional(),
    })
    .optional(),
  value: z.string().optional(),
});

const wireDailyMetricTimeSeries = z.object({
  dailyMetric: z.string().optional(),
  timeSeries: z
    .object({
      datedValues: z.array(wireDatedValue).optional(),
    })
    .optional(),
});

/**
 * `locations.fetchMultiDailyMetricsTimeSeries` response. Only metric id + daily
 * values are kept; sub-entity breakdowns are dropped.
 */
export const performanceMultiSeriesSchema = z.object({
  multiDailyMetricTimeSeries: z
    .array(
      z.object({
        dailyMetricTimeSeries: z.array(wireDailyMetricTimeSeries).optional(),
      })
    )
    .optional(),
});

export type WirePerformanceMultiSeries = z.infer<
  typeof performanceMultiSeriesSchema
>;

/**
 * `locations.searchkeywords.impressions.monthly.list` response: each phrase has either `value` (an exact
 * count of unique users, an int64 sent as a string) or `threshold` (the real number is below it).
 */
export const searchKeywordsPageSchema = z.object({
  searchKeywordsCounts: z
    .array(
      z.object({
        searchKeyword: z.string(),
        insightsValue: z
          .object({ value: z.string().optional(), threshold: z.string().optional() })
          .optional(),
      })
    )
    .optional(),
  nextPageToken: z.string().optional(),
});

export type WireSearchKeywordsPage = z.infer<typeof searchKeywordsPageSchema>;

/** `placeActionTypeMetadata.list`: the link types Google offers a location (empty when none). */
export const placeActionTypesPageSchema = z.object({
  placeActionTypeMetadata: z
    .array(z.object({ placeActionType: z.string(), displayName: z.string().optional() }))
    .optional(),
  nextPageToken: z.string().optional(),
});

/** One `PlaceActionLink`. `isPreferred`, `isEditable` and `isDisabled` are omitted by Google when false. */
export const wirePlaceActionLinkSchema = z.object({
  name: z.string(),
  uri: z.string(),
  placeActionType: z.string(),
  isPreferred: z.boolean().optional(),
  isEditable: z.boolean().optional(),
  isDisabled: z.boolean().optional(),
  providerType: z.string().optional(),
});

/** `placeActionLinks.list` response (an empty object when the location has no links). */
export const placeActionLinksPageSchema = z.object({
  placeActionLinks: z.array(wirePlaceActionLinkSchema).optional(),
  nextPageToken: z.string().optional(),
});

const LOCAL_POST_NAME =
  /^accounts\/[\w-]+\/locations\/[\w-]+\/localPosts\/[\w-]+$/;

/** Google `Date`: calendar parts, no timezone. */
const wireDateSchema = z.object({
  year: z.number().int(),
  month: z.number().int(),
  day: z.number().int(),
});

/** Google `TimeOfDay` (hours and minutes are all FoundNearBy uses). */
const wireTimeSchema = z.object({
  hours: z.number().int().optional(),
  minutes: z.number().int().optional(),
});

/** My Business v4 localPosts resource (subset FoundNearBy uses). */
export const wireLocalPostSchema = z.object({
  name: z.string().regex(LOCAL_POST_NAME),
  languageCode: z.string().optional(),
  summary: z.string().optional(),
  topicType: z.string().optional(),
  callToAction: z
    .object({
      actionType: z.string().optional(),
      url: z.string().optional(),
    })
    .optional(),
  media: z
    .array(
      z.object({
        mediaFormat: z.string().optional(),
        sourceUrl: z.string().optional(),
        googleUrl: z.string().optional(),
      })
    )
    .optional(),
  event: z
    .object({
      title: z.string().optional(),
      schedule: z
        .object({
          startDate: wireDateSchema.optional(),
          startTime: wireTimeSchema.optional(),
          endDate: wireDateSchema.optional(),
          endTime: wireTimeSchema.optional(),
        })
        .optional(),
    })
    .optional(),
  offer: z
    .object({
      couponCode: z.string().optional(),
      redeemOnlineUrl: z.string().optional(),
      termsConditions: z.string().optional(),
    })
    .optional(),
  state: z.string().optional(),
  createTime: z.string().optional(),
  updateTime: z.string().optional(),
});

/** Inferred wire local post after schema parse. */
export type WireLocalPost = z.infer<typeof wireLocalPostSchema>;

/** `accounts.locations.localPosts.list` page. */
export const localPostsPageSchema = z.object({
  localPosts: z.array(wireLocalPostSchema).optional(),
  nextPageToken: z.string().optional(),
});

const MEDIA_NAME =
  /^accounts\/[\w-]+\/locations\/[\w-]+\/media\/[\w-]+$/;

/** My Business v4 mediaItems resource (subset FoundNearBy uses). */
export const wireMediaItemSchema = z.object({
  name: z.string().regex(MEDIA_NAME),
  mediaFormat: z.string().optional(),
  sourceUrl: z.string().optional(),
  googleUrl: z.string().optional(),
  thumbnailUrl: z.string().optional(),
  description: z.string().optional(),
  createTime: z.string().optional(),
  /** `category` is read as a plain string so a value Google adds later never breaks the list. */
  locationAssociation: z.object({ category: z.string().optional() }).passthrough().optional(),
  /** Only whether it is present matters (a non-owner photo); names are never kept. */
  attribution: z.object({}).passthrough().optional(),
});

/** Inferred wire media item after schema parse. */
export type WireMediaItem = z.infer<typeof wireMediaItemSchema>;

/** `media:startUpload`: the reference to send a photo's bytes into, then create the item from. */
export const mediaDataRefSchema = z.object({ resourceName: z.string().min(1).max(2000) });

/** `accounts.locations.media.list` page. */
export const mediaPageSchema = z.object({
  mediaItems: z.array(wireMediaItemSchema).optional(),
  nextPageToken: z.string().optional(),
  totalMediaItemCount: z.number().int().nonnegative().optional(),
});

/** Just the phone block, read before a phone write (Google needs it re-sent whole). */
export const phoneNumbersReadSchema = z.object({
  phoneNumbers: z
    .object({
      primaryPhone: z.string().optional(),
      additionalPhones: z.array(z.string()).optional(),
    })
    .optional(),
});

/** `categories.list` page: categories that match a search. */
export const categoriesPageSchema = z.object({
  categories: z.array(wireCategorySchema).optional(),
  nextPageToken: z.string().optional(),
});

/**
 * The service list as Google sent it, every key kept (price, language, structured
 * ids, anything Google adds later), plus the primary category's id. Used to write
 * the list back unchanged apart from what FoundNearBy adds, so a write can never
 * silently drop a field FoundNearBy does not model.
 */
export const serviceItemsReadSchema = z.object({
  serviceItems: z.array(z.record(z.string(), z.unknown())).optional(),
  categories: z
    .object({
      primaryCategory: z
        .object({
          name: z.string().optional(),
          serviceTypes: z
            .array(z.object({ displayName: z.string().optional() }))
            .optional(),
        })
        .optional(),
    })
    .optional(),
});
