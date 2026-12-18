export function formatDateRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime())) return 'Date unknown';

  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();
  const sameDay = sameMonth && start.getDate() === end.getDate();

  const fmtMonthDay = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const fmtFull = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  if (sameDay || Number.isNaN(end.getTime())) {
    return fmtFull(start);
  }
  if (sameMonth) {
    return `${fmtMonthDay(start)}–${end.getDate()}, ${start.getFullYear()}`;
  }
  if (sameYear) {
    return `${fmtMonthDay(start)} – ${fmtFull(end)}`;
  }
  return `${fmtFull(start)} – ${fmtFull(end)}`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatCoords(lat: number, lng: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

export function formatDistance(km: number): string {
  const miles = km * 0.621371;
  if (miles === 0) return '0 mi';
  if (miles < 0.1) return `${Math.round(miles * 5280).toLocaleString()} ft`;
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles).toLocaleString()} mi`;
}

export function kmToMiles(km: number): number {
  return Math.round(km * 0.621371);
}

/**
 * Returns true when a label looks like raw geographic coordinates
 * (e.g. "24.51°N, 152.14°W" or "47.61, -122.33").
 */
export function isCoordinateLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return false;
  if (/\d+(?:\.\d+)?\s*°\s*[NSEW]/i.test(trimmed)) return true;
  if (/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(trimmed)) return true;
  return false;
}

/**
 * Extracts distinct named cities in chronological visit order, excluding raw
 * coordinate fallbacks and dropping redundant "Near X" entries when "X" itself
 * is already visited on the trip.
 */
export function extractDistinctCities(places: { city: string }[]): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const p of places) {
    const city = p.city?.trim();
    if (!city || isCoordinateLabel(city) || seen.has(city)) continue;
    seen.add(city);
    ordered.push(city);
  }
  return ordered.filter((c) => {
    if (c.startsWith('Near ')) {
      const base = c.slice(5);
      if (seen.has(base)) return false;
    }
    return true;
  });
}

/**
 * Formats a clean multi-city trip title showing up to `maxCities` named cities
 * (default 4) with a "+N more" suffix for longer multi-city itineraries.
 * Never includes coordinate strings.
 */
export function formatMultiCityTitle(
  places: { city: string; country?: string }[],
  startDate: string,
  maxCities = 4
): string {
  const cities = extractDistinctCities(places);
  const startObj = new Date(startDate);
  const startYear = Number.isNaN(startObj.getTime()) ? '' : String(startObj.getFullYear());
  const startMonth = Number.isNaN(startObj.getTime())
    ? ''
    : startObj.toLocaleString('en-US', { month: 'short' });

  if (cities.length === 0) {
    const namedCountry = places.find(
      (p) => p.country && p.country !== 'Global' && !isCoordinateLabel(p.country)
    )?.country;
    const base = namedCountry || 'Journey';
    return startMonth && startYear ? `${base} · ${startMonth} ${startYear}` : base;
  }
  if (cities.length === 1) {
    return startMonth && startYear ? `${cities[0]} · ${startMonth} ${startYear}` : cities[0];
  }
  if (cities.length === 2) {
    return `${cities[0]} & ${cities[1]}`;
  }
  if (cities.length <= maxCities) {
    return `${cities.slice(0, -1).join(', ')} & ${cities[cities.length - 1]}`;
  }
  const shown = cities.slice(0, maxCities).join(', ');
  return `${shown} +${cities.length - maxCities} more`;
}

/**
 * Computes a smooth quadratic arc between two coordinates for long-haul flight
 * legs so flight paths curve gracefully across the Leaflet projection.
 */
export function buildCurvedArc(
  start: [number, number],
  end: [number, number],
  segments = 36
): [number, number][] {
  const [lat1, lng1] = start;
  const [lat2, lng2] = end;

  // Handle antimeridian cleanly by choosing shortest longitudinal path
  let adjustedLng2 = lng2;
  if (Math.abs(lng2 - lng1) > 180) {
    adjustedLng2 = lng2 > lng1 ? lng2 - 360 : lng2 + 360;
  }

  const dLat = lat2 - lat1;
  const dLng = adjustedLng2 - lng1;
  const dist = Math.hypot(dLat, dLng);
  const arch = Math.min(18, dist * 0.16);

  const midLat = (lat1 + lat2) / 2 + arch;
  const midLng = (lng1 + adjustedLng2) / 2;

  const pts: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const inv = 1 - t;
    const lat = inv * inv * lat1 + 2 * inv * t * midLat + t * t * lat2;
    const lng = inv * inv * lng1 + 2 * inv * t * midLng + t * t * adjustedLng2;
    pts.push([lat, lng]);
  }
  return pts;
}
