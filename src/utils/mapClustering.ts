import { PlaceVisit } from '../types/travel';

export interface IndexedPlace {
  place: PlaceVisit;
  originalIndex: number;
  mx: number; // Normalized Web Mercator X in [0, 1]
  my: number; // Normalized Web Mercator Y in [0, 1]
}

export interface ViewportBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface SingleMarkerItem {
  kind: 'single';
  id: string;
  place: PlaceVisit;
  originalIndex: number;
  lat: number;
  lng: number;
}

export interface ClusterMarkerItem {
  kind: 'cluster';
  id: string;
  count: number;
  lat: number;
  lng: number;
  color: string;
  isMultiTrip: boolean;
  bounds: ViewportBounds;
}

export type MapMarkerItem = SingleMarkerItem | ClusterMarkerItem;

const DEG_TO_RAD = Math.PI / 180;

export function latLngToMercator(lat: number, lng: number): [number, number] {
  const mx = (lng + 180) / 360;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin(clampedLat * DEG_TO_RAD);
  const my = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
  return [mx, my];
}

export function indexPlacesForMap(places: PlaceVisit[]): IndexedPlace[] {
  return places.map((place, originalIndex) => {
    const [mx, my] = latLngToMercator(place.lat, place.lng);
    return { place, originalIndex, mx, my };
  });
}

function isInPaddedBounds(
  lat: number,
  lng: number,
  bounds: ViewportBounds | null
): boolean {
  if (!bounds) return true;

  const latSpan = Math.max(0.05, bounds.north - bounds.south);
  const latPad = Math.min(20, latSpan * 0.25);
  if (lat < bounds.south - latPad || lat > bounds.north + latPad) {
    return false;
  }

  // If viewport spans almost the whole world horizontally, don't cull longitude
  const crossesAntimeridian = bounds.west > bounds.east;
  const lngSpan = crossesAntimeridian
    ? 360 - bounds.west + bounds.east
    : bounds.east - bounds.west;

  if (lngSpan >= 300) return true;

  const lngPad = Math.min(40, Math.max(0.05, lngSpan * 0.25));
  if (crossesAntimeridian) {
    return lng >= bounds.west - lngPad || lng <= bounds.east + lngPad;
  }
  return lng >= bounds.west - lngPad && lng <= bounds.east + lngPad;
}

/**
 * Fast O(N) viewport-culled pixel-grid clustering in Web Mercator space.
 * Reduces thousands of DOM markers down to ~15-60 visible pins/clusters at any zoom.
 */
export function buildClusteredMarkers(
  indexedPlaces: IndexedPlace[],
  bounds: ViewportBounds | null,
  zoom: number,
  selectedPlaceId: string | null,
  tripColorById: Record<string, string>,
  options?: {
    clusterRadiusPx?: number;
    maxClusterZoom?: number;
    disableClusteringWhenFew?: boolean;
  }
): MapMarkerItem[] {
  if (indexedPlaces.length === 0) return [];

  const clusterRadiusPx = options?.clusterRadiusPx ?? 48;
  const maxClusterZoom = options?.maxClusterZoom ?? 14;
  const disableClusteringWhenFew = options?.disableClusteringWhenFew ?? false;

  const items: MapMarkerItem[] = [];
  let selectedItem: IndexedPlace | null = null;

  // Step 1: Viewport culling (always preserve selected place)
  const visible: IndexedPlace[] = [];
  for (let i = 0; i < indexedPlaces.length; i++) {
    const entry = indexedPlaces[i];
    if (entry.place.id === selectedPlaceId) {
      selectedItem = entry;
      continue;
    }
    if (isInPaddedBounds(entry.place.lat, entry.place.lng, bounds)) {
      visible.push(entry);
    }
  }

  const shouldSkipClustering =
    zoom >= maxClusterZoom ||
    (disableClusteringWhenFew && indexedPlaces.length <= 20);

  if (shouldSkipClustering) {
    // Cap unclustered markers at extreme density so mobile DOM never blows up
    const maxIndividual = 140;
    const step =
      visible.length > maxIndividual ? visible.length / maxIndividual : 1;
    const count = Math.min(visible.length, maxIndividual);
    for (let k = 0; k < count; k++) {
      const entry = visible[Math.floor(k * step)];
      items.push({
        kind: 'single',
        id: entry.place.id,
        place: entry.place,
        originalIndex: entry.originalIndex,
        lat: entry.place.lat,
        lng: entry.place.lng,
      });
    }
  } else {
    // Step 2: Grid-cell spatial clustering in pixel space at current zoom
    const worldPx = 256 * Math.pow(2, zoom);
    const invCell = 1 / clusterRadiusPx;

    interface Bucket {
      entries: IndexedPlace[];
      sumLat: number;
      sumLng: number;
      north: number;
      south: number;
      east: number;
      west: number;
      firstTripId: string;
      isMultiTrip: boolean;
      tripCounts: Map<string, number>;
    }

    const buckets = new Map<string, Bucket>();

    for (let i = 0; i < visible.length; i++) {
      const entry = visible[i];
      const gx = Math.floor(entry.mx * worldPx * invCell);
      const gy = Math.floor(entry.my * worldPx * invCell);
      const key = `${gx}:${gy}`;

      const existing = buckets.get(key);
      if (!existing) {
        const tripCounts = new Map<string, number>();
        tripCounts.set(entry.place.tripId, 1);
        buckets.set(key, {
          entries: [entry],
          sumLat: entry.place.lat,
          sumLng: entry.place.lng,
          north: entry.place.lat,
          south: entry.place.lat,
          east: entry.place.lng,
          west: entry.place.lng,
          firstTripId: entry.place.tripId,
          isMultiTrip: false,
          tripCounts,
        });
      } else {
        existing.entries.push(entry);
        existing.sumLat += entry.place.lat;
        existing.sumLng += entry.place.lng;
        if (entry.place.lat > existing.north) existing.north = entry.place.lat;
        if (entry.place.lat < existing.south) existing.south = entry.place.lat;
        if (entry.place.lng > existing.east) existing.east = entry.place.lng;
        if (entry.place.lng < existing.west) existing.west = entry.place.lng;
        if (entry.place.tripId !== existing.firstTripId) {
          existing.isMultiTrip = true;
        }
        existing.tripCounts.set(
          entry.place.tripId,
          (existing.tripCounts.get(entry.place.tripId) || 0) + 1
        );
      }
    }

    for (const [key, bucket] of buckets.entries()) {
      if (bucket.entries.length === 1) {
        const entry = bucket.entries[0];
        items.push({
          kind: 'single',
          id: entry.place.id,
          place: entry.place,
          originalIndex: entry.originalIndex,
          lat: entry.place.lat,
          lng: entry.place.lng,
        });
      } else {
        let dominantTripId = bucket.firstTripId;
        if (bucket.isMultiTrip) {
          let bestCount = -1;
          for (const [tid, cnt] of bucket.tripCounts.entries()) {
            if (cnt > bestCount) {
              bestCount = cnt;
              dominantTripId = tid;
            }
          }
        }
        const color = bucket.isMultiTrip
          ? '#0F172A'
          : tripColorById[dominantTripId] || '#1D4ED8';

        items.push({
          kind: 'cluster',
          id: `cluster-${Math.round(zoom)}-${key}`,
          count: bucket.entries.length,
          lat: bucket.sumLat / bucket.entries.length,
          lng: bucket.sumLng / bucket.entries.length,
          color,
          isMultiTrip: bucket.isMultiTrip,
          bounds: {
            north: bucket.north,
            south: bucket.south,
            east: bucket.east,
            west: bucket.west,
          },
        });
      }
    }
  }

  if (selectedItem) {
    items.push({
      kind: 'single',
      id: selectedItem.place.id,
      place: selectedItem.place,
      originalIndex: selectedItem.originalIndex,
      lat: selectedItem.place.lat,
      lng: selectedItem.place.lng,
    });
  }

  return items;
}
