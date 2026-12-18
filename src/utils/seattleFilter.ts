import { AtlasDataset, PlaceVisit, Trip } from '../types/travel';
import {
  GEO_VERSION,
  getPNWBorderCountry,
  resolveNearestCity,
} from '../data/worldCities';
import {
  extractDistinctCities,
  formatMultiCityTitle,
  isCoordinateLabel,
  kmToMiles,
} from './formatters';

/**
 * South-to-north waypoints along the eastern border of Oregon and Washington
 * with Idaho (42°N OR–ID–NV tripoint -> Snake River / Hells Canyon -> 49°N).
 * West of this curve (within lat 42.0..49.0 and south of the US–Canada border)
 * lies Washington and Oregon; east lies Idaho.
 */
const WA_OR_EAST_BORDER: [number, number][] = [
  [42.0, -117.026],
  [43.82, -117.026],
  [44.25, -116.92],
  [44.85, -116.85],
  [45.55, -116.46],
  [46.0, -116.915],
  [46.42, -117.031],
  [49.05, -117.031],
];

function getWaOrEastBorderLng(lat: number): number {
  for (let i = 0; i < WA_OR_EAST_BORDER.length - 1; i++) {
    const [lat1, lng1] = WA_OR_EAST_BORDER[i];
    const [lat2, lng2] = WA_OR_EAST_BORDER[i + 1];
    if (lat >= lat1 && lat <= lat2) {
      const t = lat2 === lat1 ? 0 : (lat - lat1) / (lat2 - lat1);
      return lng1 + t * (lng2 - lng1);
    }
  }
  return -117.031;
}

export function isWashingtonOrOregonCoord(lat: number, lng: number): boolean {
  // Quick bounding box: OR south border (42°N) to WA north border (49°N),
  // Pacific coast (-125°W) to Hells Canyon easternmost bend (-116.45°W)
  if (lat < 42.0 || lat > 49.0 || lng < -125.0 || lng > -116.45) {
    return false;
  }

  // Respect the US–Canada border so Victoria, Vancouver, and BC are never hidden
  if (lat >= 45.5 && getPNWBorderCountry(lat, lng) === 'Canada') {
    return false;
  }

  // Respect the WA/OR–Idaho eastern border so Idaho is not hidden
  if (lng > getWaOrEastBorderLng(lat)) {
    return false;
  }

  return true;
}

export function isWashingtonOrOregonPlace(place: PlaceVisit): boolean {
  return isWashingtonOrOregonCoord(place.lat, place.lng);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanTripMetadata(
  trip: Trip,
  remainingPlaces: PlaceVisit[],
  removedPlaces: PlaceVisit[]
): Trip {
  // Determine dominant remaining city/region/country
  const cityScore = new Map<
    string,
    { score: number; city: string; country: string; lat: number; lng: number }
  >();
  for (const p of remainingPlaces) {
    const key = `${p.city}|${p.country}`;
    const prev = cityScore.get(key);
    if (prev) {
      prev.score += p.visitCount || 1;
    } else {
      cityScore.set(key, {
        score: p.visitCount || 1,
        city: p.city,
        country: p.country,
        lat: p.lat,
        lng: p.lng,
      });
    }
  }

  let dominant = {
    score: -1,
    city: remainingPlaces[0].city,
    country: remainingPlaces[0].country,
    lat: remainingPlaces[0].lat,
    lng: remainingPlaces[0].lng,
  };
  for (const item of cityScore.values()) {
    if (item.score > dominant.score) dominant = item;
  }

  const removedCityNames = Array.from(
    new Set(
      removedPlaces
        .map((p) => p.city.trim())
        .filter((c) => c.length > 0 && !isCoordinateLabel(c))
    )
  );
  const removedCityRegex =
    removedCityNames.length > 0
      ? new RegExp(
          `\\b(${removedCityNames.map(escapeRegExp).join('|')})\\b`,
          'i'
        )
      : null;

  const looksAutoTitle =
    /^.+ · [A-Z][a-z]{2} \d{4}$/.test(trip.title) ||
    /^.+ & .+$/.test(trip.title) ||
    /\+\d+ more$/.test(trip.title) ||
    isCoordinateLabel(trip.title);

  let title = trip.title;
  if (
    removedPlaces.length > 0 &&
    (looksAutoTitle || (removedCityRegex && removedCityRegex.test(title)))
  ) {
    title = formatMultiCityTitle(remainingPlaces, trip.startDate);
  }

  let summary = trip.summary;
  if (
    removedPlaces.length > 0 &&
    (summary.startsWith('Imported from Google Timeline covering') ||
      (removedCityRegex && removedCityRegex.test(summary)) ||
      isCoordinateLabel(summary))
  ) {
    const distinctCities = extractDistinctCities(remainingPlaces);
    const summaryCities =
      distinctCities.length === 0
        ? dominant.country !== 'Global'
          ? dominant.country
          : 'multiple destinations'
        : distinctCities.length <= 5
        ? distinctCities.join(', ')
        : `${distinctCities.slice(0, 5).join(', ')} and ${distinctCities.length - 5} more`;
    if (summary.startsWith('Imported from Google Timeline covering')) {
      summary = `Imported from Google Timeline covering ${remainingPlaces.length} recorded ${
        remainingPlaces.length === 1 ? 'stop' : 'stops'
      } across ${summaryCities}.`;
    } else {
      for (const city of removedCityNames) {
        const escaped = escapeRegExp(city);
        summary = summary
          .replace(new RegExp(`\\b${escaped},\\s*`, 'gi'), '')
          .replace(new RegExp(`,\\s*${escaped}\\b`, 'gi'), '')
          .replace(new RegExp(`\\b${escaped}\\b`, 'gi'), distinctCities[0] || dominant.city);
      }
    }
  }

  let region = trip.region;
  let country = trip.country;
  const lowerRegion = trip.region.trim().toLowerCase();
  if (lowerRegion === 'washington' || lowerRegion === 'oregon') {
    const resolved = resolveNearestCity(dominant.lat, dominant.lng);
    region = resolved.region;
    country = dominant.country;
  }

  if (
    title === trip.title &&
    summary === trip.summary &&
    region === trip.region &&
    country === trip.country
  ) {
    return trip;
  }

  return {
    ...trip,
    title,
    summary,
    region,
    country,
  };
}

/**
 * Returns a non-destructive derived dataset with Washington and Oregon
 * stops, WA/OR-only trips, and WA/OR-connected route legs excluded.
 */
export function filterOutSeattle(dataset: AtlasDataset): AtlasDataset {
  const places: PlaceVisit[] = [];
  const removedByTrip = new Map<string, PlaceVisit[]>();

  for (const p of dataset.places) {
    if (isWashingtonOrOregonPlace(p)) {
      const removedList = removedByTrip.get(p.tripId);
      if (removedList) removedList.push(p);
      else removedByTrip.set(p.tripId, [p]);
    } else {
      places.push(p);
    }
  }

  const placesByTrip = new Map<string, PlaceVisit[]>();
  for (const p of places) {
    const list = placesByTrip.get(p.tripId);
    if (list) {
      list.push(p);
    } else {
      placesByTrip.set(p.tripId, [p]);
    }
  }

  const trips: Trip[] = [];
  const keptTripIds = new Set<string>();

  for (const trip of dataset.trips) {
    const remaining = placesByTrip.get(trip.id);
    if (!remaining || remaining.length === 0) continue;
    const lowerRegion = trip.region.trim().toLowerCase();
    if (
      /home\s+archive$/i.test(trip.title.trim()) &&
      (lowerRegion === 'washington' || lowerRegion === 'oregon')
    ) {
      continue;
    }

    keptTripIds.add(trip.id);
    trips.push(cleanTripMetadata(trip, remaining, removedByTrip.get(trip.id) || []));
  }

  const keptPlaces = places.filter((p) => keptTripIds.has(p.tripId));

  const routes = dataset.routes.filter((r) => {
    if (!keptTripIds.has(r.tripId)) return false;
    if (r.path.length === 0) return false;
    const start = r.path[0];
    const end = r.path[r.path.length - 1];
    if (
      isWashingtonOrOregonCoord(start[0], start[1]) ||
      isWashingtonOrOregonCoord(end[0], end[1])
    ) {
      return false;
    }
    return true;
  });

  return {
    ...dataset,
    trips,
    places: keptPlaces,
    routes,
  };
}

/**
 * Returns a non-destructive derived dataset containing only trips whose total
 * logged distance exceeds `minMiles` (along with their associated places and routes).
 */
export function filterLongTrips(
  dataset: AtlasDataset,
  minMiles = 1000
): AtlasDataset {
  const trips = dataset.trips.filter((t) => kmToMiles(t.totalDistanceKm || 0) > minMiles);
  const keptTripIds = new Set(trips.map((t) => t.id));
  const places = dataset.places.filter((p) => keptTripIds.has(p.tripId));
  const routes = dataset.routes.filter((r) => keptTripIds.has(r.tripId));

  return {
    ...dataset,
    trips,
    places,
    routes,
  };
}

/**
 * Re-resolves cached place cities/countries and auto-generated trip titles
 * using the latest border-aware gazetteer so previously imported datasets
 * immediately fix misclassified PNW / Washington locations.
 */
export function reconcileAtlasLocations(dataset: AtlasDataset): AtlasDataset {
  if (dataset.source.geoVersion === GEO_VERSION) {
    return dataset;
  }

  const updatedPlaces: PlaceVisit[] = dataset.places.map((p) => {
    const loc = resolveNearestCity(p.lat, p.lng);
    let name = p.name;
    if (name.startsWith('Visited Stop · ')) {
      name = `Visited Stop · ${loc.city}`;
    } else if (name.startsWith('Home Base · ')) {
      name = `Home Base · ${loc.city}`;
    }
    return {
      ...p,
      name,
      city: loc.city,
      country: loc.country,
    };
  });

  const placesByTrip = new Map<string, PlaceVisit[]>();
  for (const p of updatedPlaces) {
    const list = placesByTrip.get(p.tripId);
    if (list) list.push(p);
    else placesByTrip.set(p.tripId, [p]);
  }

  const updatedTrips: Trip[] = dataset.trips.map((trip) => {
    const tPlaces = placesByTrip.get(trip.id);
    if (!tPlaces || tPlaces.length === 0) return trip;

    const namedPlaces = tPlaces.filter((p) => !isCoordinateLabel(p.city));
    const domPool = namedPlaces.length > 0 ? namedPlaces : tPlaces;

    const counts = new Map<
      string,
      { score: number; city: string; region: string; country: string }
    >();
    for (const p of domPool) {
      const loc = resolveNearestCity(p.lat, p.lng);
      const key = `${loc.city}|${loc.country}`;
      const prev = counts.get(key);
      if (prev) prev.score += p.visitCount || 1;
      else
        counts.set(key, {
          score: p.visitCount || 1,
          city: loc.city,
          region: loc.region,
          country: loc.country,
        });
    }

    let dom = Array.from(counts.values())[0];
    for (const item of counts.values()) {
      if (item.score > dom.score) dom = item;
    }

    const isHomeArchive = /Home Archive$/i.test(trip.title);
    const distinctCities = extractDistinctCities(tPlaces);

    // Refresh auto-generated titles & summaries when location classification or multi-city formatting changes
    const looksAutoTitle =
      isHomeArchive ||
      /^.+ · [A-Z][a-z]{2} \d{4}$/.test(trip.title) ||
      /^.+ & .+$/.test(trip.title) ||
      /\+\d+ more$/.test(trip.title) ||
      isCoordinateLabel(trip.title);

    const newTitle = looksAutoTitle
      ? isHomeArchive
        ? `${dom.city} Home Archive`
        : formatMultiCityTitle(tPlaces, trip.startDate)
      : trip.title;

    const summaryCities =
      distinctCities.length === 0
        ? dom.country !== 'Global'
          ? dom.country
          : 'multiple destinations'
        : distinctCities.length <= 5
        ? distinctCities.join(', ')
        : `${distinctCities.slice(0, 5).join(', ')} and ${distinctCities.length - 5} more`;

    const looksAutoSummary =
      trip.summary.startsWith('Imported from Google Timeline covering') ||
      trip.summary.startsWith('Frequent local stays and favorite neighborhood stops');

    const newSummary = looksAutoSummary
      ? isHomeArchive
        ? `Frequent local stays and favorite neighborhood stops logged around ${dom.city}, ${dom.country}.`
        : `Imported from Google Timeline covering ${tPlaces.length} recorded ${
            tPlaces.length === 1 ? 'stop' : 'stops'
          } across ${summaryCities}.`
      : trip.summary;

    return {
      ...trip,
      title: newTitle,
      summary: newSummary,
      region: dom.region,
      country: dom.country,
    };
  });

  return {
    ...dataset,
    source: {
      ...dataset.source,
      geoVersion: GEO_VERSION,
    },
    trips: updatedTrips,
    places: updatedPlaces,
  };
}
