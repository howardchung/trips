import {
  AtlasDataset,
  DailyTravelEntry,
  HomeLocation,
  PlaceCategory,
  PlaceVisit,
  TransportMode,
  TravelRoute,
  Trip,
} from '../types/travel';
import { GEO_VERSION, haversineKm, resolveNearestCity } from '../data/worldCities';
import {
  extractDistinctCities,
  formatMultiCityTitle,
  isCoordinateLabel,
} from './formatters';

const MAX_STOPS_PER_TRIP = 80;

/**
 * Evenly samples stops across a long trip while guaranteeing:
 * 1. The first and last stops are preserved.
 * 2. At least one stop from every distinct city visited is preserved.
 * 3. Remaining slots are spaced uniformly across the entire trip timeline.
 */
function sampleTripPlacesEvenly(allPlaces: PlaceVisit[], maxStops: number): PlaceVisit[] {
  if (allPlaces.length <= maxStops) return allPlaces;

  const pickedIndices = new Set<number>();
  pickedIndices.add(0);
  pickedIndices.add(allPlaces.length - 1);

  // Guarantee every visited city is represented (picking the most-visited stop in each city)
  const bestIndexByCity = new Map<string, { idx: number; visits: number }>();
  allPlaces.forEach((p, idx) => {
    const key = `${p.city}|${p.country}`;
    const prev = bestIndexByCity.get(key);
    if (!prev || p.visitCount > prev.visits) {
      bestIndexByCity.set(key, { idx, visits: p.visitCount });
    }
  });
  for (const { idx } of bestIndexByCity.values()) {
    if (pickedIndices.size < maxStops) {
      pickedIndices.add(idx);
    }
  }

  // Fill remaining slots evenly across unpicked stops
  const remainingSlots = maxStops - pickedIndices.size;
  if (remainingSlots > 0) {
    const candidates: number[] = [];
    for (let i = 0; i < allPlaces.length; i++) {
      if (!pickedIndices.has(i)) candidates.push(i);
    }
    const step = candidates.length / remainingSlots;
    for (let k = 0; k < remainingSlots; k++) {
      const pick = candidates[Math.min(candidates.length - 1, Math.floor(k * step))];
      pickedIndices.add(pick);
    }
  }

  return Array.from(pickedIndices)
    .sort((a, b) => a - b)
    .map((idx, seq) => ({
      ...allPlaces[idx],
      id: `place-${allPlaces[idx].tripId}-${seq + 1}`,
    }));
}

const TRIP_PALETTE = [
  '#1D4ED8', // Editorial Cobalt
  '#0F766E', // Deep Teal
  '#B45309', // Warm Ochre
  '#4338CA', // Indigo Ink
  '#BE123C', // Cinnabar
  '#15803D', // Pine Green
  '#6D28D9', // Slate Plum
  '#0369A1', // Cerulean
];

interface RawVisit {
  lat: number;
  lng: number;
  startTime: string;
  endTime: string;
  localStartDate?: string;
  localEndDate?: string;
  name?: string;
  address?: string;
  semanticType?: string;
  placeId?: string;
}

interface RawActivity {
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  startTime: string;
  endTime: string;
  localStartDate?: string;
  localEndDate?: string;
  mode: TransportMode;
  distanceKm: number;
  path: [number, number][];
}

interface RawTripMemory {
  startTime: string;
  endTime: string;
  distanceFromOriginKm?: number;
}

export const PARSER_VERSION = 10;

function computeDurationMinutes(startTime: string, endTime: string): number {
  const startMs = new Date(startTime).getTime();
  const endMs = new Date(endTime).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return 0;
  }
  return (endMs - startMs) / 60_000;
}

export interface ParseProgress {
  stage: string;
  detail: string;
}

/**
 * Parses Google Timeline coordinate formats:
 * - "37.7749°, -122.4194°" (Android/iOS on-device Timeline.json)
 * - "geo:37.7749,-122.4194"
 * - { latitudeE7, longitudeE7 } or { latE7, lngE7 }
 * - { latitude, longitude } or { lat, lng }
 */
function parseLatLng(input: unknown): [number, number] | null {
  if (!input) return null;

  if (typeof input === 'string') {
    const cleaned = input.replace(/^geo:/i, '').replace(/°/g, '').trim();
    const parts = cleaned.split(/[,\s]+/).filter(Boolean);
    if (parts.length >= 2) {
      const lat = parseFloat(parts[0]);
      const lng = parseFloat(parts[1]);
      if (isValidCoord(lat, lng)) return [lat, lng];
    }
    return null;
  }

  if (typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (typeof obj.latLng === 'string') {
      return parseLatLng(obj.latLng);
    }
    if (typeof obj.latitudeE7 === 'number' && typeof obj.longitudeE7 === 'number') {
      const lat = obj.latitudeE7 / 1e7;
      const lng = obj.longitudeE7 / 1e7;
      if (isValidCoord(lat, lng)) return [lat, lng];
    }
    if (typeof obj.latE7 === 'number' && typeof obj.lngE7 === 'number') {
      const lat = obj.latE7 / 1e7;
      const lng = obj.lngE7 / 1e7;
      if (isValidCoord(lat, lng)) return [lat, lng];
    }
    if (typeof obj.latitude === 'number' && typeof obj.longitude === 'number') {
      if (isValidCoord(obj.latitude, obj.longitude)) return [obj.latitude, obj.longitude];
    }
    if (typeof obj.lat === 'number' && typeof obj.lng === 'number') {
      if (isValidCoord(obj.lat, obj.lng)) return [obj.lat, obj.lng];
    }
  }

  return null;
}

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001)
  );
}

function normalizeIsoTime(input: unknown): string | null {
  if (!input) return null;
  if (typeof input === 'string') {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof input === 'number') {
    const ms = input > 1e11 ? input : input * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

/**
 * Extracts the local YYYY-MM-DD calendar date from a raw timestamp string
 * (preserving its embedded timezone offset instead of shifting to UTC).
 */
function extractLocalDate(input: unknown, fallbackIso: string): string {
  if (typeof input === 'string') {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(input.trim());
    if (m) return m[1];
  }
  return fallbackIso.slice(0, 10);
}

function sanitizeActivityDistanceKm(
  rawDistMeters: number,
  straightKm: number,
  isFlight: boolean
): number {
  if (!(rawDistMeters > 0)) return straightKm;
  const rawKm = rawDistMeters / 1000;
  // Guard against Google Timeline null-island glitches (e.g. 12,343 km for a 200 m drive)
  // and double-counted flight distances
  const maxRatio = isFlight ? 1.45 : 2.2;
  const maxExcess = isFlight ? 250 : 300;
  if (straightKm < 5 && rawKm > 250) {
    return straightKm;
  }
  if (rawKm > straightKm * maxRatio && rawKm - straightKm > maxExcess) {
    return straightKm;
  }
  return rawKm;
}

function mapActivityMode(
  rawType?: string,
  straightKm = 0,
  durationHours = 0
): TransportMode {
  const t = (rawType || '').toUpperCase();
  if (t.includes('FLY')) {
    // Reject short drives around airports misclassified by Google as FLYING
    return straightKm >= 80 ? 'flight' : 'drive';
  }

  // Google Timeline occasionally mislabels real flights as IN_TRAIN, IN_PASSENGER_VEHICLE,
  // or UNKNOWN_ACTIVITY_TYPE. Straight-line speeds >= 250 km/h over >= 180 km are airborne
  // (faster than any car, ferry, or even high-speed rail including stations/curvature).
  if (
    straightKm >= 180 &&
    durationHours > 0.2 &&
    durationHours <= 18 &&
    straightKm / durationHours >= 250
  ) {
    return 'flight';
  }

  if (t.includes('TRAIN') || t.includes('RAIL')) return 'train';
  if (t.includes('SUBWAY') || t.includes('TRAM') || t.includes('BUS') || t.includes('TRANSIT')) return 'transit';
  if (t.includes('FERRY') || t.includes('BOAT') || t.includes('SAIL')) return 'ferry';
  if (t.includes('WALK') || t.includes('RUN') || t.includes('HIK')) return 'walk';
  if (t.includes('CYCL') || t.includes('BIK')) return 'cycling';
  if (t.includes('VEHICLE') || t.includes('DRIV') || t.includes('CAR') || t.includes('MOTOR')) return 'drive';

  return 'other';
}

/**
 * Recovers genuine flights where Google Timeline omitted the activity segment
 * entirely and jumped directly from a departure-city visit to an arrival-city
 * visit (e.g., merging the flight duration into the airport arrival visit).
 * Thresholds (>= 350 km and >= 210 km/h straight-line average, <= 20 h) cleanly
 * exclude drives, cruises, multi-day gaps, and even European high-speed trains.
 */
function recoverMissingFlightsFromVisits(
  visits: RawVisit[],
  activities: RawActivity[]
): void {
  if (visits.length < 2) return;

  const existingFlights = activities
    .filter((a) => a.mode === 'flight')
    .map((a) => ({
      startMs: new Date(a.startTime).getTime(),
      endMs: new Date(a.endTime).getTime(),
      startLat: a.startLat,
      startLng: a.startLng,
      endLat: a.endLat,
      endLng: a.endLng,
      straightKm: haversineKm(a.startLat, a.startLng, a.endLat, a.endLng),
    }));

  const sortedVisits = [...visits]
    .map((v) => ({
      v,
      startMs: new Date(v.startTime).getTime(),
      endMs: new Date(v.endTime).getTime(),
    }))
    .filter((x) => !Number.isNaN(x.startMs) && !Number.isNaN(x.endMs))
    .sort((a, b) => a.startMs - b.startMs);

  const WINDOW_PAD_MS = 3 * 3_600_000;

  for (let i = 0; i < sortedVisits.length - 1; i++) {
    const cur = sortedVisits[i];
    const next = sortedVisits[i + 1];

    const distKm = haversineKm(cur.v.lat, cur.v.lng, next.v.lat, next.v.lng);
    if (distKm < 350) continue;

    const gapHrs = (next.startMs - cur.endMs) / 3_600_000;
    const spanHrs = (next.endMs - cur.endMs) / 3_600_000;
    const effectiveHrs = gapHrs >= 0.25 ? gapHrs : Math.max(0.5, spanHrs);

    if (effectiveHrs <= 0 || effectiveHrs > 20) continue;
    if (distKm / effectiveHrs < 210) continue;

    const recStartTime = cur.v.endTime;
    const recEndTime = gapHrs >= 0.25 ? next.v.startTime : next.v.endTime;
    const recStartMs = new Date(recStartTime).getTime();
    const recEndMs = new Date(recEndTime).getTime();

    const OVERLAP_TOLERANCE_MS = 15 * 60_000;
    const alreadyCovered = existingFlights.some((f) => {
      // A person cannot be on two overlapping flights at the same time (e.g., a
      // visit-to-visit jump spanning connecting legs like CLT -> ATL -> SEA, or a
      // flight whose GPS started mid-air).
      const overlapMs = Math.min(f.endMs, recEndMs) - Math.max(f.startMs, recStartMs);
      if (overlapMs > OVERLAP_TOLERANCE_MS) return true;

      return (
        f.startMs <= next.endMs + WINDOW_PAD_MS &&
        f.endMs >= cur.startMs - WINDOW_PAD_MS &&
        haversineKm(f.startLat, f.startLng, cur.v.lat, cur.v.lng) < 250 &&
        haversineKm(f.endLat, f.endLng, next.v.lat, next.v.lng) < 250
      );
    });
    if (alreadyCovered) continue;

    const recovered: RawActivity = {
      startLat: cur.v.lat,
      startLng: cur.v.lng,
      endLat: next.v.lat,
      endLng: next.v.lng,
      startTime: recStartTime,
      endTime: recEndTime,
      mode: 'flight',
      distanceKm: distKm,
      path: [
        [cur.v.lat, cur.v.lng],
        [next.v.lat, next.v.lng],
      ],
    };

    activities.push(recovered);
    existingFlights.push({
      startMs: new Date(recovered.startTime).getTime(),
      endMs: new Date(recovered.endTime).getTime(),
      startLat: recovered.startLat,
      startLng: recovered.startLng,
      endLat: recovered.endLat,
      endLng: recovered.endLng,
      straightKm: distKm,
    });
  }
}

function inferCategory(name?: string, semanticType?: string): PlaceCategory {
  const combined = `${name || ''} ${semanticType || ''}`.toLowerCase();
  if (combined.includes('airport') || combined.includes('station') || combined.includes('terminal')) return 'transit';
  if (combined.includes('hotel') || combined.includes('inn') || combined.includes('resort') || combined.includes('airbnb') || combined.includes('hostel')) return 'stay';
  if (combined.includes('museum') || combined.includes('gallery') || combined.includes('library')) return 'museum';
  if (combined.includes('park') || combined.includes('lake') || combined.includes('beach') || combined.includes('trail') || combined.includes('mountain') || combined.includes('garden')) return 'nature';
  if (combined.includes('cafe') || combined.includes('coffee') || combined.includes('restaurant') || combined.includes('bar') || combined.includes('ramen') || combined.includes('bakery') || combined.includes('tea')) return 'dining';
  if (combined.includes('temple') || combined.includes('shrine') || combined.includes('castle') || combined.includes('bridge') || combined.includes('tower') || combined.includes('plaza')) return 'landmark';
  if (combined.includes('home') || combined.includes('work')) return 'neighborhood';
  return 'landmark';
}

function extractFromJsonObject(
  data: unknown,
  visits: RawVisit[],
  activities: RawActivity[],
  tripMemories: RawTripMemory[],
  formatsFound: Set<string>,
  explicitHomeRef?: { coord: [number, number] | null }
): number {
  if (!data || typeof data !== 'object') return 0;
  const root = data as Record<string, unknown>;
  let rawCount = 0;

  // Capture explicit HOME location from userLocationProfile if available
  if (
    explicitHomeRef &&
    !explicitHomeRef.coord &&
    root.userLocationProfile &&
    typeof root.userLocationProfile === 'object'
  ) {
    const profile = root.userLocationProfile as Record<string, unknown>;
    if (Array.isArray(profile.frequentPlaces)) {
      for (const fp of profile.frequentPlaces) {
        if (!fp || typeof fp !== 'object') continue;
        const fpo = fp as Record<string, unknown>;
        if (typeof fpo.label === 'string' && fpo.label.toUpperCase() === 'HOME') {
          const coord = parseLatLng(fpo.placeLocation) || parseLatLng(fpo);
          if (coord) {
            explicitHomeRef.coord = coord;
            break;
          }
        }
      }
    }
  }

  // Format 1: Modern On-Device Android/iOS Timeline.json (`semanticSegments`)
  if (Array.isArray(root.semanticSegments)) {
    formatsFound.add('Google Timeline (semanticSegments)');
    rawCount += root.semanticSegments.length;

    let explicitActivityCount = 0;
    const pathFallbackActivities: RawActivity[] = [];

    for (const seg of root.semanticSegments) {
      if (!seg || typeof seg !== 'object') continue;
      const s = seg as Record<string, unknown>;
      const startTime = normalizeIsoTime(s.startTime) || new Date().toISOString();
      const endTime = normalizeIsoTime(s.endTime) || startTime;
      const localStartDate = extractLocalDate(s.startTime, startTime);
      const localEndDate = extractLocalDate(s.endTime, endTime);

      // Trip memory
      if (s.timelineMemory && typeof s.timelineMemory === 'object') {
        const tm = s.timelineMemory as Record<string, unknown>;
        if (tm.trip && typeof tm.trip === 'object') {
          const tripObj = tm.trip as Record<string, unknown>;
          tripMemories.push({
            startTime,
            endTime,
            distanceFromOriginKm:
              typeof tripObj.distanceFromOriginKms === 'number'
                ? tripObj.distanceFromOriginKms
                : undefined,
          });
        }
      }

      // Visit
      if (s.visit && typeof s.visit === 'object') {
        const startTz = s.startTimeTimezoneUtcOffsetMinutes;
        const endTz = s.endTimeTimezoneUtcOffsetMinutes;
        // A stationary place never jumps >= 2 hours in UTC offset (DST is only 1 hour).
        // Google Timeline occasionally wraps an entire flight as a low-probability visit
        // pinned to a mid-flight GPS ping (e.g., over Iceland on Paris -> Seattle).
        const isFlightWrappedAsVisit =
          typeof startTz === 'number' &&
          typeof endTz === 'number' &&
          Math.abs(endTz - startTz) >= 120;

        if (!isFlightWrappedAsVisit) {
          const visit = s.visit as Record<string, unknown>;
          const top = (visit.topCandidate || {}) as Record<string, unknown>;
          const coord =
            parseLatLng(top.placeLocation) ||
            parseLatLng(visit.placeLocation) ||
            parseLatLng(top.latLng);

          if (coord) {
            visits.push({
              lat: coord[0],
              lng: coord[1],
              startTime,
              endTime,
              localStartDate,
              localEndDate,
              name: typeof top.name === 'string' ? top.name : undefined,
              address: typeof top.address === 'string' ? top.address : undefined,
              semanticType: typeof top.semanticType === 'string' ? top.semanticType : undefined,
              placeId: typeof top.placeId === 'string' ? top.placeId : undefined,
            });
          }
        }
      }

      // Activity
      if (s.activity && typeof s.activity === 'object') {
        const act = s.activity as Record<string, unknown>;
        const startCoord = parseLatLng(act.start);
        const endCoord = parseLatLng(act.end);
        const top = (act.topCandidate || {}) as Record<string, unknown>;
        if (startCoord && endCoord) {
          const straightKm = haversineKm(
            startCoord[0],
            startCoord[1],
            endCoord[0],
            endCoord[1]
          );
          const durationHours = Math.max(
            0,
            (new Date(endTime).getTime() - new Date(startTime).getTime()) / 3_600_000
          );
          let mode = mapActivityMode(
            typeof top.type === 'string' ? top.type : undefined,
            straightKm,
            durationHours
          );
          if (
            mode === 'flight' &&
            straightKm < 450 &&
            durationHours > 0 &&
            straightKm / durationHours < 240
          ) {
            const startLoc = resolveNearestCity(startCoord[0], startCoord[1]);
            const endLoc = resolveNearestCity(endCoord[0], endCoord[1]);
            const isLocalAnchorageBushFlight =
              (startLoc.city === 'Near Anchorage' && endLoc.city === 'Anchorage') ||
              (startLoc.city === 'Anchorage' && endLoc.city === 'Near Anchorage');
            if (isLocalAnchorageBushFlight) {
              mode = 'other';
            }
          }
          const distMeters = typeof act.distanceMeters === 'number' ? act.distanceMeters : 0;
          const distKm = sanitizeActivityDistanceKm(
            distMeters,
            straightKm,
            mode === 'flight'
          );
          if (distKm >= 0.4) {
            explicitActivityCount += 1;
            activities.push({
              startLat: startCoord[0],
              startLng: startCoord[1],
              endLat: endCoord[0],
              endLng: endCoord[1],
              startTime,
              endTime,
              localStartDate,
              localEndDate,
              mode,
              distanceKm: distKm,
              path: [startCoord, endCoord],
            });
          }
        }
      }

      // TimelinePath (2-hour GPS breadcrumb chunks — keep only as non-flight fallback if no explicit activities exist)
      if (Array.isArray(s.timelinePath) && s.timelinePath.length >= 2) {
        const pts: [number, number][] = [];
        const step = Math.max(1, Math.floor(s.timelinePath.length / 18));
        for (let i = 0; i < s.timelinePath.length; i += step) {
          const p = s.timelinePath[i] as Record<string, unknown>;
          const coord = parseLatLng(p?.point);
          if (coord) pts.push(coord);
        }
        const last = s.timelinePath[s.timelinePath.length - 1] as Record<string, unknown>;
        const lastCoord = parseLatLng(last?.point);
        if (lastCoord && pts.length > 0) {
          const prev = pts[pts.length - 1];
          if (prev[0] !== lastCoord[0] || prev[1] !== lastCoord[1]) {
            pts.push(lastCoord);
          }
        }
        if (pts.length >= 2) {
          const distKm = haversineKm(
            pts[0][0],
            pts[0][1],
            pts[pts.length - 1][0],
            pts[pts.length - 1][1]
          );
          if (distKm >= 2) {
            pathFallbackActivities.push({
              startLat: pts[0][0],
              startLng: pts[0][1],
              endLat: pts[pts.length - 1][0],
              endLng: pts[pts.length - 1][1],
              startTime,
              endTime,
              mode: distKm > 35 ? 'drive' : 'other',
              distanceKm: distKm,
              path: pts,
            });
          }
        }
      }
    }

    if (explicitActivityCount === 0 && pathFallbackActivities.length > 0) {
      activities.push(...pathFallbackActivities);
    }
  }

  // Format 2: Classic Google Takeout Semantic Location History (`timelineObjects`)
  if (Array.isArray(root.timelineObjects)) {
    formatsFound.add('Google Takeout (Semantic Location History)');
    rawCount += root.timelineObjects.length;

    for (const item of root.timelineObjects) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;

      if (obj.placeVisit && typeof obj.placeVisit === 'object') {
        const pv = obj.placeVisit as Record<string, unknown>;
        const loc = (pv.location || {}) as Record<string, unknown>;
        const dur = (pv.duration || {}) as Record<string, unknown>;
        const coord = parseLatLng(loc) || parseLatLng(pv.centerLatE7 ? { latE7: pv.centerLatE7, lngE7: pv.centerLngE7 } : null);
        const startTime =
          normalizeIsoTime(dur.startTimestamp) ||
          normalizeIsoTime(dur.startTimestampMs ? Number(dur.startTimestampMs) : null) ||
          new Date().toISOString();
        const endTime =
          normalizeIsoTime(dur.endTimestamp) ||
          normalizeIsoTime(dur.endTimestampMs ? Number(dur.endTimestampMs) : null) ||
          startTime;

        if (coord) {
          visits.push({
            lat: coord[0],
            lng: coord[1],
            startTime,
            endTime,
            name: typeof loc.name === 'string' ? loc.name : undefined,
            address: typeof loc.address === 'string' ? loc.address : undefined,
            semanticType: typeof loc.semanticType === 'string' ? loc.semanticType : undefined,
            placeId: typeof loc.placeId === 'string' ? loc.placeId : undefined,
          });
        }
      }

      if (obj.activitySegment && typeof obj.activitySegment === 'object') {
        const as = obj.activitySegment as Record<string, unknown>;
        const startCoord = parseLatLng(as.startLocation);
        const endCoord = parseLatLng(as.endLocation);
        const dur = (as.duration || {}) as Record<string, unknown>;
        const startTime =
          normalizeIsoTime(dur.startTimestamp) ||
          normalizeIsoTime(dur.startTimestampMs ? Number(dur.startTimestampMs) : null) ||
          new Date().toISOString();
        const endTime =
          normalizeIsoTime(dur.endTimestamp) ||
          normalizeIsoTime(dur.endTimestampMs ? Number(dur.endTimestampMs) : null) ||
          startTime;

        if (startCoord && endCoord) {
          const path: [number, number][] = [startCoord];
          const wp = as.waypointPath as Record<string, unknown> | undefined;
          if (wp && Array.isArray(wp.waypoints)) {
            const step = Math.max(1, Math.floor(wp.waypoints.length / 20));
            for (let i = 0; i < wp.waypoints.length; i += step) {
              const c = parseLatLng(wp.waypoints[i]);
              if (c) path.push(c);
            }
          }
          path.push(endCoord);

          const rawDist = typeof as.distance === 'number' ? as.distance : 0;
          const straightKm = haversineKm(
            startCoord[0],
            startCoord[1],
            endCoord[0],
            endCoord[1]
          );
          const durationHours = Math.max(
            0,
            (new Date(endTime).getTime() - new Date(startTime).getTime()) / 3_600_000
          );
          const mode = mapActivityMode(
            typeof as.activityType === 'string' ? as.activityType : undefined,
            straightKm,
            durationHours
          );
          const distKm = sanitizeActivityDistanceKm(
            rawDist,
            straightKm,
            mode === 'flight'
          );

          if (distKm >= 0.4) {
            activities.push({
              startLat: startCoord[0],
              startLng: startCoord[1],
              endLat: endCoord[0],
              endLng: endCoord[1],
              startTime,
              endTime,
              mode,
              distanceKm: distKm,
              path,
            });
          }
        }
      }
    }
  }

  // Format 3: Classic Google Takeout Raw Records (`locations`)
  if (Array.isArray(root.locations) && root.locations.length > 0) {
    formatsFound.add('Google Takeout (Records.json)');
    rawCount += root.locations.length;

    // Sample & cluster stationary stay-points so even huge Records.json stays responsive
    const step = Math.max(1, Math.floor(root.locations.length / 6000));
    let clusterLat = 0;
    let clusterLng = 0;
    let clusterCount = 0;
    let clusterStart = '';
    let clusterEnd = '';

    const flushCluster = () => {
      if (clusterCount >= 2 && clusterStart && clusterEnd) {
        const durMin = (new Date(clusterEnd).getTime() - new Date(clusterStart).getTime()) / 60000;
        if (durMin >= 20 || clusterCount >= 4) {
          visits.push({
            lat: clusterLat / clusterCount,
            lng: clusterLng / clusterCount,
            startTime: clusterStart,
            endTime: clusterEnd,
          });
        }
      }
      clusterLat = 0;
      clusterLng = 0;
      clusterCount = 0;
      clusterStart = '';
      clusterEnd = '';
    };

    for (let i = 0; i < root.locations.length; i += step) {
      const rec = root.locations[i] as Record<string, unknown>;
      const coord = parseLatLng(rec);
      const ts =
        normalizeIsoTime(rec.timestamp) ||
        normalizeIsoTime(rec.timestampMs ? Number(rec.timestampMs) : null);
      if (!coord || !ts) continue;

      if (clusterCount === 0) {
        clusterLat = coord[0];
        clusterLng = coord[1];
        clusterCount = 1;
        clusterStart = ts;
        clusterEnd = ts;
      } else {
        const dist = haversineKm(clusterLat / clusterCount, clusterLng / clusterCount, coord[0], coord[1]);
        const gapHours = Math.abs(new Date(ts).getTime() - new Date(clusterEnd).getTime()) / 3600000;
        if (dist <= 0.5 && gapHours <= 6) {
          clusterLat += coord[0];
          clusterLng += coord[1];
          clusterCount += 1;
          clusterEnd = ts;
        } else {
          flushCluster();
          clusterLat = coord[0];
          clusterLng = coord[1];
          clusterCount = 1;
          clusterStart = ts;
          clusterEnd = ts;
        }
      }
    }
    flushCluster();
  }

  // Format 4: Fallback if rawSignals exist and semanticSegments was empty
  if (visits.length === 0 && Array.isArray(root.rawSignals)) {
    formatsFound.add('Google Timeline (rawSignals)');
    rawCount += root.rawSignals.length;
    const step = Math.max(1, Math.floor(root.rawSignals.length / 2500));
    let lastCoord: [number, number] | null = null;
    for (let i = 0; i < root.rawSignals.length; i += step) {
      const sig = root.rawSignals[i] as Record<string, unknown>;
      const pos = sig.position as Record<string, unknown> | undefined;
      if (!pos) continue;
      const coord = parseLatLng(pos.LatLng || pos.latLng || pos.point);
      const ts = normalizeIsoTime(pos.timestamp);
      if (!coord || !ts) continue;
      if (!lastCoord || haversineKm(lastCoord[0], lastCoord[1], coord[0], coord[1]) > 5) {
        visits.push({
          lat: coord[0],
          lng: coord[1],
          startTime: ts,
          endTime: ts,
        });
        lastCoord = coord;
      }
    }
  }

  // Format 5: Generic array of location points / places
  if (Array.isArray(data)) {
    formatsFound.add('JSON Location Array');
    rawCount += data.length;
    for (const item of data) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const coord = parseLatLng(obj) || parseLatLng(obj.location) || parseLatLng(obj.coordinates);
      if (!coord) continue;
      const startTime =
        normalizeIsoTime(obj.startTime || obj.timestamp || obj.date) || new Date().toISOString();
      const endTime = normalizeIsoTime(obj.endTime) || startTime;
      visits.push({
        lat: coord[0],
        lng: coord[1],
        startTime,
        endTime,
        name: typeof obj.name === 'string' ? obj.name : typeof obj.title === 'string' ? obj.title : undefined,
        address: typeof obj.address === 'string' ? obj.address : undefined,
      });
    }
  }

  return rawCount;
}

function buildTripsFromParsedData(
  fileName: string,
  rawVisits: RawVisit[],
  rawActivities: RawActivity[],
  tripMemories: RawTripMemory[],
  formatLabel: string,
  rawSegmentCount: number,
  explicitHomeCoord: [number, number] | null = null
): AtlasDataset {
  // Sort chronologically
  const sortedVisits = [...rawVisits].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );

  // Deduplicate rapid micro-visits within ~150m in the same day/trip bucket, while preserving visitCount and true dwell duration
  const normalizedVisits: (RawVisit & {
    city: string;
    region: string;
    country: string;
    visitCount: number;
    durationMinutes: number;
  })[] = [];

  for (const v of sortedVisits) {
    // Skip home/work semantic noise if we have plenty of visits, or keep as home base info
    const loc = resolveNearestCity(v.lat, v.lng);
    const vStartMs = new Date(v.startTime).getTime();
    const vEndMs = new Date(v.endTime).getTime();
    const visitDurMin = computeDurationMinutes(v.startTime, v.endTime);
    const prev = normalizedVisits[normalizedVisits.length - 1];
    if (
      prev &&
      haversineKm(prev.lat, prev.lng, v.lat, v.lng) < 0.2 &&
      Math.abs(vStartMs - new Date(prev.endTime).getTime()) < 1000 * 60 * 60 * 12
    ) {
      const prevEndMs = new Date(prev.endTime).getTime();
      if (!Number.isNaN(vStartMs) && !Number.isNaN(vEndMs) && !Number.isNaN(prevEndMs)) {
        if (vStartMs < prevEndMs) {
          // Avoid double-counting overlapping intervals
          prev.durationMinutes += Math.max(0, (vEndMs - prevEndMs) / 60_000);
        } else {
          prev.durationMinutes += visitDurMin;
        }
      } else {
        prev.durationMinutes += visitDurMin;
      }
      prev.endTime = v.endTime > prev.endTime ? v.endTime : prev.endTime;
      prev.visitCount += 1;
      if (!prev.name && v.name) prev.name = v.name;
      continue;
    }

    normalizedVisits.push({
      ...v,
      city: loc.city,
      region: loc.region,
      country: loc.country,
      visitCount: 1,
      durationMinutes: visitDurMin,
    });
  }

  // Detect primary home city (most frequent city across timeline)
  const cityFreq = new Map<string, { count: number; lat: number; lng: number }>();
  for (const v of normalizedVisits) {
    const key = `${v.city}|${v.country}`;
    const existing = cityFreq.get(key);
    if (existing) {
      existing.count += v.visitCount;
    } else {
      cityFreq.set(key, { count: v.visitCount, lat: v.lat, lng: v.lng });
    }
  }

  let homeCenter: { lat: number; lng: number; key: string } | null = null;
  if (cityFreq.size > 1) {
    let maxCount = 0;
    for (const [key, info] of cityFreq.entries()) {
      if (info.count > maxCount) {
        maxCount = info.count;
        homeCenter = { lat: info.lat, lng: info.lng, key };
      }
    }
    // Only treat as home base if at least 20% of total visits occurred there and > 5 visits
    if (maxCount < 5 || maxCount < normalizedVisits.length * 0.18) {
      homeCenter = null;
    }
  }

  // Group visits into Trips
  interface TripBucket {
    visits: typeof normalizedVisits;
    startDate: string;
    endDate: string;
    primaryCity: string;
    region: string;
    country: string;
    isHomeBase?: boolean;
  }

  const buckets: TripBucket[] = [];

  if (tripMemories.length > 0 && normalizedVisits.length > 0) {
    // Use Google's explicit trip memories first!
    const usedVisitIdx = new Set<number>();
    const sortedMemories = [...tripMemories].sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );

    for (const tm of sortedMemories) {
      const tStart = new Date(tm.startTime).getTime() - 1000 * 60 * 60 * 6;
      const tEnd = new Date(tm.endTime).getTime() + 1000 * 60 * 60 * 6;
      const matched: typeof normalizedVisits = [];

      normalizedVisits.forEach((v, idx) => {
        const vt = new Date(v.startTime).getTime();
        if (vt >= tStart && vt <= tEnd) {
          matched.push(v);
          usedVisitIdx.add(idx);
        }
      });

      if (matched.length > 0) {
        const topLoc = pickDominantLocation(matched);
        buckets.push({
          visits: matched,
          startDate: matched[0].startTime,
          endDate: matched[matched.length - 1].endTime,
          primaryCity: topLoc.city,
          region: topLoc.region,
          country: topLoc.country,
        });
      }
    }

    // Collect remaining away-from-home visits into geographic journeys
    const leftovers = normalizedVisits.filter((_, idx) => !usedVisitIdx.has(idx));
    if (leftovers.length > 0) {
      const extraBuckets = clusterVisitsIntoTrips(leftovers, homeCenter);
      buckets.push(...extraBuckets);
    }
  } else {
    buckets.push(...clusterVisitsIntoTrips(normalizedVisits, homeCenter));
  }

  // Sort buckets newest first for editorial presentation
  buckets.sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime());

  // Pre-assign each raw activity to at most ONE trip bucket so boundary flights are never duplicated
  const bucketBounds = buckets.map((b, idx) => ({
    idx,
    isHomeBase: Boolean(b.isHomeBase),
    startMs: new Date(b.startDate).getTime(),
    endMs: new Date(b.endDate).getTime(),
  }));

  const activitiesByBucket = new Map<number, RawActivity[]>();
  const MATCH_PADDING_MS = 1000 * 60 * 60 * 12;

  for (const act of rawActivities) {
    const actStart = new Date(act.startTime).getTime();
    const actEnd = new Date(act.endTime).getTime();
    if (Number.isNaN(actStart)) continue;
    const midMs = Number.isNaN(actEnd) ? actStart : (actStart + actEnd) / 2;

    let bestBucketIdx = -1;
    let bestScore = Infinity;

    for (const b of bucketBounds) {
      if (midMs < b.startMs - MATCH_PADDING_MS || midMs > b.endMs + MATCH_PADDING_MS) {
        continue;
      }
      // Prefer non-home trips over Home Archive, and exact containment over padded boundary matches
      const distOutside =
        midMs < b.startMs
          ? b.startMs - midMs
          : midMs > b.endMs
          ? midMs - b.endMs
          : 0;
      const homePenalty = b.isHomeBase ? 1000 * 60 * 60 * 48 : 0;
      const spanTieBreak = Math.min(b.endMs - b.startMs, 1000 * 60 * 60 * 24 * 365) * 1e-6;
      const score = distOutside + homePenalty + spanTieBreak;
      if (score < bestScore) {
        bestScore = score;
        bestBucketIdx = b.idx;
      }
    }

    if (bestBucketIdx >= 0) {
      const list = activitiesByBucket.get(bestBucketIdx);
      if (list) list.push(act);
      else activitiesByBucket.set(bestBucketIdx, [act]);
    }
  }

  // Cap extreme raw-file marker bloat per trip while retaining top representative stays
  const trips: Trip[] = [];
  const places: PlaceVisit[] = [];
  const routes: TravelRoute[] = [];

  buckets.forEach((bucket, index) => {
    const tripId = `trip-import-${index + 1}`;
    const color = TRIP_PALETTE[index % TRIP_PALETTE.length];

    // Deduplicate identical locations within a single trip (cluster within 300m)
    const allUniquePlaces: PlaceVisit[] = [];
    for (const v of bucket.visits) {
      const existing = allUniquePlaces.find((p) => haversineKm(p.lat, p.lng, v.lat, v.lng) < 0.3);
      if (existing) {
        existing.visitCount += v.visitCount;
        existing.durationMinutes =
          Math.round(((existing.durationMinutes || 0) + v.durationMinutes) * 10) / 10;
        if (v.startTime < existing.startTime) existing.startTime = v.startTime;
        if (v.endTime > existing.endTime) existing.endTime = v.endTime;
        if (existing.name.startsWith('Stop in ') && v.name) existing.name = v.name;
        continue;
      }

      const fallbackName = v.name
        ? v.name
        : v.semanticType === 'TYPE_HOME' || v.semanticType === 'INFERRED_HOME'
        ? `Home Base · ${v.city}`
        : `Visited Stop · ${v.city}`;

      allUniquePlaces.push({
        id: `place-${tripId}-${allUniquePlaces.length + 1}`,
        name: fallbackName,
        city: v.city,
        country: v.country,
        address: v.address,
        lat: v.lat,
        lng: v.lng,
        startTime: v.startTime,
        endTime: v.endTime,
        durationMinutes: Math.round(v.durationMinutes * 10) / 10,
        category: inferCategory(v.name, v.semanticType),
        semanticType: v.semanticType,
        placeId: v.placeId,
        visitCount: v.visitCount,
        tripId,
      });
    }

    if (allUniquePlaces.length === 0) return;

    // Evenly sample long trips instead of truncating after N stops
    const tripPlaces = sampleTripPlacesEvenly(allUniquePlaces, MAX_STOPS_PER_TRIP);

    const matchedActivities = activitiesByBucket.get(index) || [];

    let totalDistanceKm = 0;

    if (matchedActivities.length > 0) {
      for (const a of matchedActivities) {
        totalDistanceKm += a.distanceKm;
      }

      // Always preserve every real flight segment; evenly sample non-flight legs if a trip has >120 segments
      const flightActs = matchedActivities.filter((a) => a.mode === 'flight');
      const otherActs = matchedActivities.filter((a) => a.mode !== 'flight');
      const maxOther = Math.max(0, 120 - flightActs.length);

      let keptOther = otherActs;
      if (otherActs.length > maxOther) {
        keptOther = [];
        if (maxOther > 0) {
          const step = otherActs.length / maxOther;
          for (let i = 0; i < maxOther; i++) {
            keptOther.push(otherActs[Math.floor(i * step)]);
          }
        }
      }

      const keptActivities = [...flightActs, ...keptOther].sort(
        (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
      );

      keptActivities.forEach((a, idx) => {
        routes.push({
          id: `route-${tripId}-${idx + 1}`,
          tripId,
          mode: a.mode,
          distanceKm: Math.round(a.distanceKm * 10) / 10,
          startTime: a.startTime,
          endTime: a.endTime,
          path: a.path,
        });
      });
    } else if (tripPlaces.length >= 2) {
      for (let i = 0; i < tripPlaces.length - 1; i++) {
        const a = tripPlaces[i];
        const b = tripPlaces[i + 1];
        const d = haversineKm(a.lat, a.lng, b.lat, b.lng);
        if (d < 0.3) continue;
        totalDistanceKm += d;
        routes.push({
          id: `route-${tripId}-${i + 1}`,
          tripId,
          // Never fabricate ghost flight segments from straight-line stop gaps
          mode: d > 450 ? 'other' : d > 35 ? 'drive' : 'walk',
          distanceKm: Math.round(d * 10) / 10,
          startTime: a.endTime,
          endTime: b.startTime,
          path: [
            [a.lat, a.lng],
            [b.lat, b.lng],
          ],
        });
      }
    }

    const allDistinctCities = extractDistinctCities(allUniquePlaces);
    const title = bucket.isHomeBase
      ? `${bucket.primaryCity} Home Archive`
      : formatMultiCityTitle(allUniquePlaces, bucket.startDate);

    const summaryCities =
      allDistinctCities.length === 0
        ? bucket.country && bucket.country !== 'Global'
          ? bucket.country
          : 'multiple destinations'
        : allDistinctCities.length <= 5
        ? allDistinctCities.join(', ')
        : `${allDistinctCities.slice(0, 5).join(', ')} and ${allDistinctCities.length - 5} more`;

    const summary = bucket.isHomeBase
      ? `Frequent local stays and favorite neighborhood stops logged around ${bucket.primaryCity}, ${bucket.country}.`
      : `Imported from Google Timeline covering ${allUniquePlaces.length} recorded ${
          allUniquePlaces.length === 1 ? 'stop' : 'stops'
        } across ${summaryCities}.`;

    trips.push({
      id: tripId,
      title,
      region: bucket.region,
      country: bucket.country,
      startDate: bucket.startDate,
      endDate: bucket.endDate,
      summary,
      color,
      totalDistanceKm: Math.round(totalDistanceKm),
    });

    places.push(...tripPlaces);
  });

  // Resolve primary home location (prefer explicit HOME from userLocationProfile, then most frequent city)
  let homeCoord: [number, number] | null = explicitHomeCoord;
  if (!homeCoord && homeCenter) {
    homeCoord = [homeCenter.lat, homeCenter.lng];
  }
  if (!homeCoord && cityFreq.size > 0) {
    let bestCount = -1;
    for (const info of cityFreq.values()) {
      if (info.count > bestCount) {
        bestCount = info.count;
        homeCoord = [info.lat, info.lng];
      }
    }
  }

  let homeLocation: HomeLocation | undefined;
  let dailyLog: DailyTravelEntry[] | undefined;

  if (homeCoord) {
    const resolvedHomeCity = resolveNearestCity(homeCoord[0], homeCoord[1]);
    homeLocation = {
      lat: homeCoord[0],
      lng: homeCoord[1],
      city: resolvedHomeCity.city,
      country: resolvedHomeCity.country,
    };
    dailyLog = buildDailyTravelLog(homeLocation, rawVisits, rawActivities, trips);
  }

  return {
    source: {
      fileName,
      importedAt: new Date().toISOString(),
      formatDetected: formatLabel || 'Google Timeline JSON',
      rawSegmentCount,
      geoVersion: GEO_VERSION,
    },
    trips,
    places,
    routes,
    homeLocation,
    dailyLog,
  };
}

function parseYmdUtcMs(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(ms) ? null : ms;
}

function formatUtcMsYmd(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildDailyTravelLog(
  home: HomeLocation,
  rawVisits: RawVisit[],
  rawActivities: RawActivity[],
  trips: Trip[]
): DailyTravelEntry[] {
  const DAY_MS = 86_400_000;
  const MAX_VISIT_SPAN_DAYS = 30;
  const byDay = new Map<string, { distKm: number; lat: number; lng: number }>();

  const recordPoint = (day: string, lat: number, lng: number) => {
    if (!day || day.length !== 10) return;
    const distKm = haversineKm(home.lat, home.lng, lat, lng);
    const existing = byDay.get(day);
    if (!existing || distKm > existing.distKm) {
      byDay.set(day, { distKm, lat, lng });
    }
  };

  for (const v of rawVisits) {
    const startDay = v.localStartDate || v.startTime.slice(0, 10);
    const endDay = v.localEndDate || v.endTime.slice(0, 10);
    const startMs = parseYmdUtcMs(startDay);
    const endMs = parseYmdUtcMs(endDay);
    if (startMs === null) continue;

    if (endMs !== null && endMs >= startMs && (endMs - startMs) / DAY_MS <= MAX_VISIT_SPAN_DAYS) {
      for (let ms = startMs; ms <= endMs; ms += DAY_MS) {
        recordPoint(formatUtcMsYmd(ms), v.lat, v.lng);
      }
    } else {
      recordPoint(startDay, v.lat, v.lng);
    }
  }

  for (const a of rawActivities) {
    const startDay = a.localStartDate || a.startTime.slice(0, 10);
    const endDay = a.localEndDate || a.endTime.slice(0, 10);
    recordPoint(startDay, a.startLat, a.startLng);
    recordPoint(endDay, a.endLat, a.endLng);
  }

  // Precompute non-home trip date spans to link calendar days to trips on the map
  const nonHomeTrips = trips
    .filter((t) => !/home\s+archive$/i.test(t.title.trim()))
    .map((t) => {
      const startDay = t.startDate.slice(0, 10);
      const endDay = t.endDate.slice(0, 10);
      const startMs = parseYmdUtcMs(startDay) ?? 0;
      const endMs = parseYmdUtcMs(endDay) ?? startMs;
      return {
        id: t.id,
        startDay,
        endDay,
        spanMs: Math.max(0, endMs - startMs),
      };
    })
    .sort((a, b) => a.spanMs - b.spanMs);

  const entries: DailyTravelEntry[] = [];
  for (const [date, info] of byDay.entries()) {
    const loc = resolveNearestCity(info.lat, info.lng);
    let tripId: string | undefined;
    for (const t of nonHomeTrips) {
      if (date >= t.startDay && date <= t.endDay) {
        tripId = t.id;
        break;
      }
    }
    entries.push({
      date,
      maxDistanceFromHomeKm: Math.round(info.distKm * 10) / 10,
      farthestCity: loc.city,
      farthestCountry: loc.country,
      lat: info.lat,
      lng: info.lng,
      tripId,
    });
  }

  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return entries;
}

function pickDominantLocation(
  visits: { city: string; region: string; country: string; visitCount: number }[]
): { city: string; region: string; country: string } {
  const namedVisits = visits.filter((v) => !isCoordinateLabel(v.city));
  const pool = namedVisits.length > 0 ? namedVisits : visits;

  const counts = new Map<string, { score: number; city: string; region: string; country: string }>();
  for (const v of pool) {
    const k = `${v.city}|${v.country}`;
    const prev = counts.get(k);
    if (prev) {
      prev.score += v.visitCount;
    } else {
      counts.set(k, { score: v.visitCount, city: v.city, region: v.region, country: v.country });
    }
  }
  let winner = { score: -1, city: pool[0].city, region: pool[0].region, country: pool[0].country };
  for (const item of counts.values()) {
    if (item.score > winner.score) winner = item;
  }
  return { city: winner.city, region: winner.region, country: winner.country };
}

function clusterVisitsIntoTrips<
  T extends { lat: number; lng: number; startTime: string; endTime: string; city: string; region: string; country: string; visitCount: number }
>(
  visits: T[],
  homeCenter: { lat: number; lng: number; key: string } | null
): {
  visits: T[];
  startDate: string;
  endDate: string;
  primaryCity: string;
  region: string;
  country: string;
  isHomeBase?: boolean;
}[] {
  const homeVisits: T[] = [];
  const travelVisits: T[] = [];

  for (const v of visits) {
    if (homeCenter && haversineKm(homeCenter.lat, homeCenter.lng, v.lat, v.lng) < 65) {
      homeVisits.push(v);
    } else {
      travelVisits.push(v);
    }
  }

  const buckets: {
    visits: T[];
    startDate: string;
    endDate: string;
    primaryCity: string;
    region: string;
    country: string;
    isHomeBase?: boolean;
  }[] = [];

  // Cluster away-from-home travel visits into distinct trips
  let current: T[] = [];
  for (const v of travelVisits) {
    if (current.length === 0) {
      current.push(v);
      continue;
    }
    const prev = current[current.length - 1];
    const gapDays =
      (new Date(v.startTime).getTime() - new Date(prev.endTime).getTime()) / (1000 * 60 * 60 * 24);
    const jumpKm = haversineKm(prev.lat, prev.lng, v.lat, v.lng);

    // Start a new trip if > 6 days gap OR jumped > 1200km with > 1 day gap
    if (gapDays > 6 || (jumpKm > 1200 && gapDays > 1.5)) {
      const dom = pickDominantLocation(current);
      buckets.push({
        visits: current,
        startDate: current[0].startTime,
        endDate: current[current.length - 1].endTime,
        primaryCity: dom.city,
        region: dom.region,
        country: dom.country,
      });
      current = [v];
    } else {
      current.push(v);
    }
  }

  if (current.length > 0) {
    const dom = pickDominantLocation(current);
    buckets.push({
      visits: current,
      startDate: current[0].startTime,
      endDate: current[current.length - 1].endTime,
      primaryCity: dom.city,
      region: dom.region,
      country: dom.country,
    });
  }

  // Include a clean Home Base summary trip if home visits exist
  if (homeVisits.length > 0) {
    const dom = pickDominantLocation(homeVisits);
    buckets.push({
      visits: homeVisits,
      startDate: homeVisits[0].startTime,
      endDate: homeVisits[homeVisits.length - 1].endTime,
      primaryCity: dom.city,
      region: dom.region,
      country: dom.country,
      isHomeBase: true,
    });
  }

  return buckets;
}

/**
 * Decompresses a gzip-compressed Blob using the native browser DecompressionStream API.
 * Checks gzip magic bytes (0x1f 0x8b) so it also handles plain JSON or responses
 * that a static host already transparently decompressed via Content-Encoding: gzip.
 */
async function readMaybeGzippedText(blob: Blob): Promise<string> {
  const header = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const isGzip = header.length >= 2 && header[0] === 0x1f && header[1] === 0x8b;

  if (!isGzip) {
    return blob.text();
  }

  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support native gzip decompression (DecompressionStream).');
  }

  const decompressedStream = blob
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return new Response(decompressedStream).text();
}

/**
 * Parses a Blob (gzip-compressed .json.gz / .gz or plain .json)
 * used for auto-loading a bundled /Timeline.json.gz stored in public/.
 */
export async function parseTimelineBlob(
  blob: Blob,
  fileName: string,
  onProgress?: (progress: ParseProgress) => void
): Promise<AtlasDataset> {
  const visits: RawVisit[] = [];
  const activities: RawActivity[] = [];
  const tripMemories: RawTripMemory[] = [];
  const formatsFound = new Set<string>();
  let totalRawSegments = 0;

  onProgress?.({
    stage: fileName.toLowerCase().endsWith('.gz') ? 'Decompressing archive' : 'Reading JSON file',
    detail: fileName,
  });

  const text = await readMaybeGzippedText(blob);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Could not parse JSON. Make sure this is a valid Timeline.json or .json.gz export.');
  }

  if (isAtlasArchiveBackup(parsed)) {
    return {
      ...parsed,
      source: {
        ...parsed.source,
        fileName,
        importedAt: new Date().toISOString(),
      },
    };
  }

  const explicitHomeRef: { coord: [number, number] | null } = { coord: null };
  totalRawSegments += extractFromJsonObject(
    parsed,
    visits,
    activities,
    tripMemories,
    formatsFound,
    explicitHomeRef
  );

  // Recover real flights where Google Timeline omitted the activity segment between distant visits
  recoverMissingFlightsFromVisits(visits, activities);

  // If no visits were found but activities exist, derive places from activity endpoints
  if (visits.length === 0 && activities.length > 0) {
    for (const act of activities) {
      visits.push({
        lat: act.startLat,
        lng: act.startLng,
        startTime: act.startTime,
        endTime: act.startTime,
      });
      visits.push({
        lat: act.endLat,
        lng: act.endLng,
        startTime: act.endTime,
        endTime: act.endTime,
      });
    }
  }

  if (visits.length === 0) {
    throw new Error(
      'No location history visits or coordinates were found in this file. Supported formats: Google Timeline.json (semanticSegments), Takeout Semantic Location History, and Records.json.'
    );
  }

  onProgress?.({
    stage: 'Organizing trips & routes',
    detail: `Clustering ${visits.length.toLocaleString()} location visits...`,
  });

  return buildTripsFromParsedData(
    fileName,
    visits,
    activities,
    tripMemories,
    Array.from(formatsFound).join(' + ') || 'Google Timeline JSON',
    totalRawSegments,
    explicitHomeRef.coord
  );
}

function isAtlasArchiveBackup(data: unknown): data is AtlasDataset {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    Array.isArray(obj.trips) &&
    Array.isArray(obj.places) &&
    typeof obj.source === 'object'
  );
}
