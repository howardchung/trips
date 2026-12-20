import { AtlasDataset, HomeLocation, PlaceVisit, Trip } from '../types/travel';
import {
  GEO_VERSION,
  haversineKm,
  resolveNearestCity,
} from '../data/worldCities';
import {
  extractDistinctCities,
  formatMultiCityTitle,
  isCoordinateLabel,
  kmToMiles,
} from './formatters';

const MIN_BIG_TRIP_DAYS = 4;
const MIN_BIG_TRIP_DISTANCE_FROM_HOME_MILES = 500;
const MIN_INTERNATIONAL_BIG_TRIP_DAYS = 3;
const FALLBACK_MIN_TOTAL_MILES = 1000;
const MS_PER_DAY = 86_400_000;

function isHomeArchiveTrip(trip: Trip): boolean {
  return /home\s+archive$/i.test(trip.title.trim());
}

function normalizeCountry(country?: string): string {
  const trimmed = (country || '').trim().toLowerCase();
  if (!trimmed || trimmed === 'global') return '';
  return trimmed;
}

function getTripDurationDays(trip: Trip): number {
  const start = new Date(trip.startDate);
  const end = new Date(trip.endDate);
  if (Number.isNaN(start.getTime())) return 1;
  if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) return 1;

  const startDay = Date.UTC(
    start.getUTCFullYear(),
    start.getUTCMonth(),
    start.getUTCDate()
  );
  const endDay = Date.UTC(
    end.getUTCFullYear(),
    end.getUTCMonth(),
    end.getUTCDate()
  );
  return Math.max(1, Math.round((endDay - startDay) / MS_PER_DAY) + 1);
}

function resolveEffectiveHomeLocation(
  dataset: AtlasDataset,
  placesByTrip: Map<string, PlaceVisit[]>
): HomeLocation | null {
  if (dataset.homeLocation) {
    return dataset.homeLocation;
  }

  // Fall back to the Home Archive trip's most-visited stop if available
  const homeTrip = dataset.trips.find(isHomeArchiveTrip);
  const pool =
    (homeTrip && placesByTrip.get(homeTrip.id)) || dataset.places;
  if (!pool || pool.length === 0) return null;

  let topPlace = pool[0];
  for (const p of pool) {
    if ((p.visitCount || 1) > (topPlace.visitCount || 1)) {
      topPlace = p;
    }
  }
  return {
    lat: topPlace.lat,
    lng: topPlace.lng,
    city: topPlace.city,
    country: topPlace.country,
  };
}

/**
 * Returns a non-destructive derived dataset containing only "big trips":
 * non-home trips that are either international for 3+ days (visiting a
 * country outside the user's home country) or multi-day (4+ days) and far
 * from home (farthest stop 500+ miles from home).
 */
export function filterBigTrips(dataset: AtlasDataset): AtlasDataset {
  const placesByTrip = new Map<string, PlaceVisit[]>();
  for (const p of dataset.places) {
    const list = placesByTrip.get(p.tripId);
    if (list) list.push(p);
    else placesByTrip.set(p.tripId, [p]);
  }

  const home = resolveEffectiveHomeLocation(dataset, placesByTrip);
  const homeCountry = normalizeCountry(home?.country);

  const trips = dataset.trips.filter((trip) => {
    if (isHomeArchiveTrip(trip)) return false;

    const durationDays = getTripDurationDays(trip);
    const tripPlaces = placesByTrip.get(trip.id) || [];

    // 1. International trip (3+ days): any stop or trip country differs from home country
    if (homeCountry && durationDays >= MIN_INTERNATIONAL_BIG_TRIP_DAYS) {
      const tripCountry = normalizeCountry(trip.country);
      if (tripCountry && tripCountry !== homeCountry) {
        return true;
      }
      for (const p of tripPlaces) {
        const stopCountry = normalizeCountry(p.country);
        if (stopCountry && stopCountry !== homeCountry) {
          return true;
        }
      }
    }

    // 2. Multi-day (4+ days) and far from home (500+ miles)
    if (durationDays < MIN_BIG_TRIP_DAYS) {
      return false;
    }

    if (home && tripPlaces.length > 0) {
      let maxMilesFromHome = 0;
      for (const p of tripPlaces) {
        const miles = haversineKm(home.lat, home.lng, p.lat, p.lng) * 0.621371;
        if (miles > maxMilesFromHome) maxMilesFromHome = miles;
      }
      return maxMilesFromHome >= MIN_BIG_TRIP_DISTANCE_FROM_HOME_MILES;
    }

    return kmToMiles(trip.totalDistanceKm || 0) >= FALLBACK_MIN_TOTAL_MILES;
  });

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
 * immediately fix misclassified locations.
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

    const isHomeArchive = isHomeArchiveTrip(trip);
    const distinctCities = extractDistinctCities(tPlaces);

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
