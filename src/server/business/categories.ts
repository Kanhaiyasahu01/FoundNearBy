type CategoryDefinition = {
  label: string;
  /** One-tap service suggestions so the owner can finish step 3 without typing. */
  services: readonly string[];
};

/**
 * India-first starter categories. Intentionally a plain static list: free text
 * is always allowed, and these labels are later mapped to Google Business
 * Profile category IDs by the GBP connector (the profile is not keyed on them).
 */
export const BUSINESS_CATEGORIES: readonly CategoryDefinition[] = [
  { label: "Salon & Beauty Parlour", services: ["Haircut", "Facial", "Hair colour", "Bridal makeup", "Waxing"] },
  { label: "Spa & Wellness", services: ["Body massage", "Aromatherapy", "Steam bath", "Couples spa"] },
  { label: "Gym & Fitness Studio", services: ["Personal training", "Yoga classes", "Zumba", "Weight loss programme"] },
  { label: "Restaurant & Cafe", services: ["Dine-in", "Takeaway", "Home delivery", "Catering", "Party orders"] },
  { label: "Bakery & Sweet Shop", services: ["Custom cakes", "Birthday cakes", "Sweets", "Snacks"] },
  { label: "Clinic & Doctor", services: ["General consultation", "Health check-up", "Vaccination", "Follow-up visit"] },
  { label: "Dental Clinic", services: ["Dental check-up", "Teeth cleaning", "Root canal", "Braces", "Teeth whitening"] },
  { label: "Coaching & Tuition", services: ["School tuition", "Competitive exam coaching", "Spoken English", "Online classes"] },
  { label: "Plumber", services: ["Leak repair", "Tap installation", "Bathroom fitting", "Drain cleaning"] },
  { label: "Electrician", services: ["Wiring", "Fan & light installation", "Inverter setup", "Fault repair"] },
  { label: "AC Repair & Service", services: ["AC installation", "AC gas refill", "AC servicing", "AC repair"] },
  { label: "Home Cleaning & Pest Control", services: ["Deep cleaning", "Sofa cleaning", "Kitchen cleaning", "Pest control"] },
  { label: "Interior Designer", services: ["Home interiors", "Modular kitchen", "Wardrobe design", "Office interiors"] },
  { label: "Photographer", services: ["Wedding photography", "Pre-wedding shoot", "Product shoot", "Event coverage"] },
  { label: "Wedding & Event Planner", services: ["Wedding planning", "Decoration", "Birthday parties", "Corporate events"] },
  { label: "Lawyer & Legal Services", services: ["Property law", "Family law", "Consumer cases", "Legal notice"] },
  { label: "Chartered Accountant", services: ["GST filing", "Income tax return", "Company registration", "Bookkeeping"] },
  { label: "Real Estate Agent", services: ["Property buying", "Property selling", "Rental", "Site visits"] },
  { label: "Car & Bike Repair Garage", services: ["General service", "Denting & painting", "Tyre change", "Battery replacement"] },
  { label: "Pharmacy & Medical Store", services: ["Prescription medicines", "Home delivery", "Health products"] },
  { label: "Grocery & Kirana Store", services: ["Daily groceries", "Home delivery", "Bulk orders"] },
  { label: "Clothing & Boutique", services: ["Ready-made wear", "Tailoring", "Bridal wear", "Alterations"] },
  { label: "Jewellery Store", services: ["Gold jewellery", "Silver jewellery", "Custom designs", "Repairs"] },
  { label: "Pet Care & Veterinary", services: ["Vet consultation", "Pet grooming", "Vaccination", "Pet boarding"] },
  { label: "Travel Agency", services: ["Holiday packages", "Flight booking", "Visa assistance", "Cab rental"] },
  { label: "Hotel & Guest House", services: ["Room booking", "Banquet hall", "Airport pickup"] },
  { label: "Other local business", services: [] },
];

/** Category labels for the datalist shown in step 1. */
export const CATEGORY_LABELS: readonly string[] = BUSINESS_CATEGORIES.map(
  (category) => category.label
);

/**
 * Service suggestions for a category. Matching is case-insensitive and falls
 * back to no suggestions for free-text categories — never guess for the owner.
 */
export function suggestServices(category: string): readonly string[] {
  const needle = category.trim().toLowerCase();
  return (
    BUSINESS_CATEGORIES.find((entry) => entry.label.toLowerCase() === needle)
      ?.services ?? []
  );
}
