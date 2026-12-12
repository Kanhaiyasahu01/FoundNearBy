import type { PriceTable } from "../../config/prices";

const MAPS_URL = "https://dataforseo.com/pricing/google-serp/google-maps-serp-api";
const BUSINESS_URL = "https://dataforseo.com/pricing/business-data/business-data-api";
const LLM_SCRAPER_URL = "https://dataforseo.com/pricing/ai-optimization/llm-scraper";
const ADS_URL = "https://dataforseo.com/pricing/keywords-data/google-ads";
const GENERAL_URL = "https://dataforseo.com/pricing";
const READ_ON = "2026-11-27";

/**
 * DataForSEO's standard prices, read from their public pricing pages on 2026-11-27. They are vendor-stated and not yet
 * proven by a real response; the test ladder (plan section 5.1) records the true cost and flips an entry to `verified`.
 * Perplexity and Google AI Overview point at the general pricing page because no deeper page was read.
 */
export const DATAFORSEO_PRICES: PriceTable = {
  mapsSearchStandard: { microUsd: 600, status: "vendor_stated", unit: "per search, queued", sourceUrl: MAPS_URL, verifiedOn: READ_ON },
  mapsSearchLive: { microUsd: 2_000, status: "vendor_stated", unit: "per search, live", sourceUrl: MAPS_URL, verifiedOn: READ_ON },
  businessInfo: { microUsd: 1_500, status: "vendor_stated", unit: "per profile, queued", sourceUrl: BUSINESS_URL, verifiedOn: READ_ON },
  businessUpdatesBase: { microUsd: 1_500, status: "vendor_stated", unit: "per request, queued", sourceUrl: BUSINESS_URL, verifiedOn: READ_ON },
  businessUpdatesPerBlock: { microUsd: 750, status: "vendor_stated", unit: "per block of ten updates", sourceUrl: BUSINESS_URL, verifiedOn: READ_ON },
  searchVolumeLive: { microUsd: 90_000, status: "vendor_stated", unit: "per request of up to 1,000 keywords, live", sourceUrl: ADS_URL, verifiedOn: READ_ON },
  searchVolumeQueued: { microUsd: 60_000, status: "vendor_stated", unit: "per request of up to 1,000 keywords, queued", sourceUrl: ADS_URL, verifiedOn: READ_ON },
  aiChatgpt: { microUsd: 4_000, status: "vendor_stated", unit: "per question", sourceUrl: LLM_SCRAPER_URL, verifiedOn: READ_ON },
  aiGemini: { microUsd: 4_000, status: "vendor_stated", unit: "per question", sourceUrl: LLM_SCRAPER_URL, verifiedOn: READ_ON },
  aiPerplexity: { microUsd: 10_600, status: "vendor_stated", unit: "per question", sourceUrl: GENERAL_URL, verifiedOn: READ_ON },
  aiGoogleAiOverview: { microUsd: 4_000, status: "vendor_stated", unit: "per question", sourceUrl: GENERAL_URL, verifiedOn: READ_ON },
  aiGrok: { microUsd: null, status: "unpriced", unit: "per question", sourceUrl: GENERAL_URL, verifiedOn: READ_ON },
  aiLlama: { microUsd: null, status: "unpriced", unit: "per question", sourceUrl: GENERAL_URL, verifiedOn: READ_ON },
  aiClaude: { microUsd: null, status: "unpriced", unit: "per question", sourceUrl: GENERAL_URL, verifiedOn: READ_ON },
};
