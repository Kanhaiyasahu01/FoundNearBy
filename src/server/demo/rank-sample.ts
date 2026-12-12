/** Invented Maps ranking history for the demo clinic: an earlier scan and a better, recent one. */

const COMPETITORS = [
  { placeId: "demo-rival-1", title: "City Dental Care", rating: 4.6, reviewCount: 212 },
  { placeId: "demo-rival-2", title: "Pearl Dental Hub", rating: 4.4, reviewCount: 148 },
  { placeId: "demo-rival-3", title: "Smile Point Clinic", rating: 4.2, reviewCount: 97 },
] as const;

/** Degrees of latitude per metre (near enough at city scale). */
const DEGREES_PER_METRE = 1 / 111_320;

export type SamplePoint = {
  row: number;
  col: number;
  lat: number;
  lng: number;
  rank: number;
  sightings: {
    placeId: string;
    rank: number;
    title: string;
    address: null;
    rating: number;
    reviewCount: number;
    category: string;
    additionalCategories: string[];
  }[];
};

/**
 * A square grid where the clinic ranks well at its own door and worse with distance. `penalty` is how many
 * places lower it ranks everywhere, so the earlier scan can be shown as worse than the latest one.
 */
export function buildSamplePoints(input: {
  center: { lat: number; lng: number };
  gridSize: number;
  radiusM: number;
  subjectPlaceId: string;
  penalty: number;
}): SamplePoint[] {
  const { center, gridSize, radiusM, subjectPlaceId, penalty } = input;
  const middle = (gridSize - 1) / 2;
  const stepLat = (radiusM / middle) * DEGREES_PER_METRE;
  const stepLng = stepLat / Math.cos((center.lat * Math.PI) / 180);

  return Array.from({ length: gridSize * gridSize }, (_, index) => {
    const row = Math.floor(index / gridSize);
    const col = index % gridSize;
    const distance = Math.abs(row - middle) + Math.abs(col - middle);
    const rank = Math.min(20, 1 + distance * 2 + ((row + col * 2) % 3) + penalty);
    const others = COMPETITORS.map((c, i) => ({
      ...c,
      rank: i + 1 >= rank ? i + 2 : i + 1,
      address: null,
      category: "Dentist",
      additionalCategories: [],
    }));
    const self = {
      placeId: subjectPlaceId,
      rank,
      title: "Bright Smile Dental Studio",
      address: null,
      rating: 4.1,
      reviewCount: 38,
      category: "Dentist",
      additionalCategories: [],
    };
    return {
      row,
      col,
      lat: center.lat + (middle - row) * stepLat,
      lng: center.lng + (col - middle) * stepLng,
      rank,
      sightings: [...others, self].sort((a, b) => a.rank - b.rank),
    };
  });
}
