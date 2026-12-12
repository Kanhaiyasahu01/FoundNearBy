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
    categories: { primaryCategory: { name: "categories/gcid:hair_salon", displayName: "Hair salon" }, additionalCategories: [{ name: "categories/gcid:beauty_salon", displayName: "Beauty salon" }] },
    profile: {
      description:
        "Family-run salon in Koregaon Park offering cuts, colour and hair spa since 2012.",
    },
    serviceItems: [
      { freeFormServiceItem: { category: "categories/gcid:hair_salon", label: { displayName: "Haircut" } } },
      { freeFormServiceItem: { category: "categories/gcid:hair_salon", label: { displayName: "Hair spa" } } },
      { freeFormServiceItem: { category: "categories/gcid:hair_salon", label: { displayName: "Beard trim" } } },
    ],
    metadata: { hasVoiceOfMerchant: true, placeId: "ChIJ_local_salon_2001" },
  },
  {
    name: "locations/2002",
    title: "QuickFix Plumbers",
    phoneNumbers: { primaryPhone: "098765 43211" },
    categories: { primaryCategory: { name: "categories/gcid:plumber", displayName: "Plumber" }, additionalCategories: [] },
    serviceArea: {
      places: {
        placeInfos: [{ placeName: "Pune" }, { placeName: "Pimpri-Chinchwad" }],
      },
    },
    serviceItems: [
      { freeFormServiceItem: { category: "categories/gcid:plumber", label: { displayName: "Leak repair" } } },
      { freeFormServiceItem: { category: "categories/gcid:plumber", label: { displayName: "Bathroom fitting" } } },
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
    categories: { primaryCategory: { name: "categories/gcid:cafe", displayName: "Cafe" }, additionalCategories: [] },
    // Google does not let every listing edit services: this one cannot.
    metadata: {
      hasVoiceOfMerchant: false,
      canModifyServiceList: false,
      placeId: "ChIJ_local_cafe_2003",
    },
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
    categories: {
      primaryCategory: {
        name: "categories/gcid:dentist",
        displayName: "Dentist",
        // Services Google predefines for the category: never duplicated as free-form.
        serviceTypes: [
          { serviceTypeId: "job_type_id:braces", displayName: "Braces" },
          { serviceTypeId: "job_type_id:root_canal", displayName: "Root canal treatment" },
        ],
      },
      additionalCategories: [],
    },
    profile: {
      description: "Dental checkups, braces and root canals. Home visits for seniors.",
    },
    serviceArea: {
      places: { placeInfos: [{ placeName: "Baner" }, { placeName: "Aundh" }] },
    },
    serviceItems: [
      { freeFormServiceItem: { category: "categories/gcid:dentist", label: { displayName: "Dental checkup" } } },
      { freeFormServiceItem: { category: "categories/gcid:dentist", label: { displayName: "Teeth whitening" } } },
      // Items FoundNearBy does not model must survive a write untouched: a
      // Google-predefined service with a price, and a labelled free-form one.
      {
        structuredServiceItem: {
          serviceTypeId: "job_type_id:braces",
          description: "Metal and clear braces.",
        },
        price: { currencyCode: "INR", units: "25000" },
      },
      {
        freeFormServiceItem: {
          category: "categories/gcid:dentist",
          label: { displayName: "Night emergency", languageCode: "en" },
        },
      },
    ],
    metadata: {
      hasVoiceOfMerchant: true,
      canModifyServiceList: true,
      placeId: "ChIJ_local_dental_2004",
    },
  },
];

/**
 * Categories the replica's `categories.list` searches, in Google's wire shape.
 * A tiny invented subset: enough to try the picker offline, not Google's real list.
 */
export const LOCAL_CATEGORY_CATALOG: readonly { name: string; displayName: string }[] = [
  { name: "categories/gcid:hair_salon", displayName: "Hair salon" },
  { name: "categories/gcid:beauty_salon", displayName: "Beauty salon" },
  { name: "categories/gcid:barber_shop", displayName: "Barber shop" },
  { name: "categories/gcid:hair_care", displayName: "Hair care" },
  { name: "categories/gcid:spa", displayName: "Spa" },
  { name: "categories/gcid:nail_salon", displayName: "Nail salon" },
  { name: "categories/gcid:plumber", displayName: "Plumber" },
  { name: "categories/gcid:electrician", displayName: "Electrician" },
  { name: "categories/gcid:cafe", displayName: "Cafe" },
  { name: "categories/gcid:coffee_shop", displayName: "Coffee shop" },
  { name: "categories/gcid:restaurant", displayName: "Restaurant" },
  { name: "categories/gcid:dentist", displayName: "Dentist" },
  { name: "categories/gcid:dental_clinic", displayName: "Dental clinic" },
  { name: "categories/gcid:pharmacy", displayName: "Pharmacy" },
  { name: "categories/gcid:medical_center", displayName: "Medical center" },
];
