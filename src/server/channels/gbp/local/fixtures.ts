import type { WireLocation } from "@/server/channels/gbp/wire/schemas";

/** Account the local replica exposes. Mirrors Account Management v1 naming. */
export const LOCAL_ACCOUNT_NAME = "accounts/1001";

/**
 * Locations served by the local replica, in Google's Business Information v1
 * wire format. They are deliberately uneven so every branch of the import
 * review is exercisable by hand:
 *
 * - a complete, verified storefront (nothing missing);
 * - a service-area business with no street address and no website;
 * - an unverified storefront with almost nothing filled in;
 * - a hybrid business (premises plus home visits).
 *
 * All data is invented test data; none of it describes a real business.
 */
export const LOCAL_LOCATIONS: readonly WireLocation[] = [
  {
    name: "locations/2001",
    title: "Sharma Hair Studio",
    storefrontAddress: {
      addressLines: ["Shop 4, Lane 7, Koregaon Park"],
      locality: "Pune",
      administrativeArea: "Maharashtra",
      postalCode: "411001",
    },
    phoneNumbers: { primaryPhone: "+91 98765 43210" },
    websiteUri: "https://sharmahairstudio.example",
    categories: { primaryCategory: { displayName: "Hair salon" } },
    profile: {
      description:
        "Family-run salon in Koregaon Park offering cuts, colour and hair spa since 2012.",
    },
    serviceItems: [
      { freeFormServiceItem: { label: { displayName: "Haircut" } } },
      { freeFormServiceItem: { label: { displayName: "Hair spa" } } },
      { freeFormServiceItem: { label: { displayName: "Beard trim" } } },
    ],
    metadata: { hasVoiceOfMerchant: true, placeId: "ChIJ_local_salon_2001" },
  },
  {
    name: "locations/2002",
    title: "QuickFix Plumbers",
    phoneNumbers: { primaryPhone: "098765 43211" },
    categories: { primaryCategory: { displayName: "Plumber" } },
    serviceArea: {
      places: {
        placeInfos: [{ placeName: "Pune" }, { placeName: "Pimpri-Chinchwad" }],
      },
    },
    serviceItems: [
      { freeFormServiceItem: { label: { displayName: "Leak repair" } } },
      { freeFormServiceItem: { label: { displayName: "Bathroom fitting" } } },
    ],
    metadata: { hasVoiceOfMerchant: true, placeId: "ChIJ_local_plumber_2002" },
  },
  {
    name: "locations/2003",
    title: "Green Leaf Cafe",
    storefrontAddress: {
      addressLines: ["12 Carter Road"],
      locality: "Mumbai",
      administrativeArea: "Maharashtra",
    },
    categories: { primaryCategory: { displayName: "Cafe" } },
    metadata: { hasVoiceOfMerchant: false, placeId: "ChIJ_local_cafe_2003" },
  },
  {
    name: "locations/2004",
    title: "Care Dental Clinic",
    storefrontAddress: {
      addressLines: ["2nd Floor, Skyline Plaza, Baner Road"],
      locality: "Pune",
      administrativeArea: "Maharashtra",
      postalCode: "411045",
    },
    phoneNumbers: { primaryPhone: "+91 98765 43212" },
    websiteUri: "https://caredental.example",
    categories: { primaryCategory: { displayName: "Dentist" } },
    profile: {
      description: "Dental checkups, braces and root canals. Home visits for seniors.",
    },
    serviceArea: {
      places: { placeInfos: [{ placeName: "Baner" }, { placeName: "Aundh" }] },
    },
    serviceItems: [
      { freeFormServiceItem: { label: { displayName: "Dental checkup" } } },
      { freeFormServiceItem: { label: { displayName: "Teeth whitening" } } },
    ],
    metadata: { hasVoiceOfMerchant: true, placeId: "ChIJ_local_dental_2004" },
  },
];
