import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  MapPin,
  Plane,
} from 'lucide-react';
import {
  AtlasDataset,
  DailyTravelEntry,
  HomeLocation,
  TransportMode,
  TravelRoute,
} from '../types/travel';
import { haversineKm, resolveNearestCity } from '../data/worldCities';
import {
  formatDistance,
  formatDuration,
  formatShortDate,
  getPlaceDurationMinutes,
  kmToMiles,
} from '../utils/formatters';
import { TravelCalendar } from './TravelCalendar';

interface StatsViewProps {
  dataset: AtlasDataset;
  allRoutes: TravelRoute[];
  allDailyLog?: DailyTravelEntry[];
  homeLocation?: HomeLocation;
  onJumpToPlace: (placeId: string) => void;
  onFocusTripOnMap: (tripId: string) => void;
}

interface FlightSegmentItem {
  id: string;
  tripId: string;
  tripTitle: string;
  startTime: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  distanceKm: number;
}

interface FlightsByYearGroup {
  year: number;
  flights: FlightSegmentItem[];
  totalKm: number;
}

interface CountryVisitSummary {
  country: string;
  firstVisitedAt: string;
  firstVisitedMs: number;
  firstPlaceId: string;
  firstCity: string;
  cityCount: number;
  stopCount: number;
}

const MODE_LABELS: Record<TransportMode, string> = {
  flight: 'Flights',
  drive: 'Road & Driving',
  train: 'Rail & Shinkansen',
  transit: 'Urban Transit',
  walk: 'Walking & Hiking',
  ferry: 'Ferry & Boat',
  cycling: 'Cycling',
  other: 'Other Segments',
};

export function StatsView({
  dataset,
  allRoutes,
  allDailyLog,
  homeLocation,
  onJumpToPlace,
  onFocusTripOnMap,
}: StatsViewProps) {
  const [expandedFlightYears, setExpandedFlightYears] = useState<Record<number, boolean>>({});
  const [countrySort, setCountrySort] = useState<'earliest' | 'newest'>('earliest');
  const stats = useMemo(() => {
    const isValidCountry = (c?: string) => {
      const trimmed = (c || '').trim();
      return trimmed.length > 0 && trimmed.toLowerCase() !== 'global';
    };
    const countries = new Set(
      dataset.places.map((p) => p.country?.trim()).filter(isValidCountry)
    );
    const cities = new Set(dataset.places.map((p) => p.city).filter(Boolean));
    const totalKm = dataset.trips.reduce((sum, t) => sum + (t.totalDistanceKm || 0), 0);

    // Year breakdown
    const yearMap = new Map<number, { trips: number; places: number; km: number }>();
    for (const t of dataset.trips) {
      const y = new Date(t.startDate).getFullYear();
      if (Number.isNaN(y)) continue;
      const cur = yearMap.get(y) || { trips: 0, places: 0, km: 0 };
      cur.trips += 1;
      cur.km += t.totalDistanceKm || 0;
      yearMap.set(y, cur);
    }
    for (const p of dataset.places) {
      const y = new Date(p.startTime).getFullYear();
      if (Number.isNaN(y)) continue;
      const cur = yearMap.get(y) || { trips: 0, places: 0, km: 0 };
      cur.places += 1;
      yearMap.set(y, cur);
    }
    const byYear = Array.from(yearMap.entries())
      .map(([year, val]) => ({ year, ...val }))
      .sort((a, b) => b.year - a.year);

    // Transport mode breakdown
    const modeMap = new Map<TransportMode, { count: number; km: number }>();
    for (const r of dataset.routes) {
      const cur = modeMap.get(r.mode) || { count: 0, km: 0 };
      cur.count += 1;
      cur.km += r.distanceKm || 0;
      modeMap.set(r.mode, cur);
    }
    const byMode = Array.from(modeMap.entries())
      .map(([mode, val]) => ({ mode, ...val }))
      .sort((a, b) => b.km - a.km);

    // Most visited places
    const topPlaces = [...dataset.places]
      .sort((a, b) => b.visitCount - a.visitCount)
      .slice(0, 8);

    const maxYearKm = Math.max(1, ...byYear.map((y) => y.km));
    const maxModeKm = Math.max(1, ...byMode.map((m) => m.km));

    // Flights by year (use allRoutes scoped to visible trips so Hide Seattle doesn't drop SEA flight legs)
    const tripById = new Map(dataset.trips.map((t) => [t.id, t]));
    const flightsByYearMap = new Map<number, FlightSegmentItem[]>();

    for (const r of allRoutes) {
      if (r.mode !== 'flight') continue;
      const trip = tripById.get(r.tripId);
      if (!trip) continue;
      if (r.path.length < 2) continue;

      const d = new Date(r.startTime || trip.startDate);
      const year = d.getFullYear();
      if (Number.isNaN(year)) continue;

      const startPt = r.path[0];
      const endPt = r.path[r.path.length - 1];
      const origin = resolveNearestCity(startPt[0], startPt[1]);
      const dest = resolveNearestCity(endPt[0], endPt[1]);

      const item: FlightSegmentItem = {
        id: r.id,
        tripId: r.tripId,
        tripTitle: trip.title,
        startTime: r.startTime || trip.startDate,
        originCity: origin.city,
        originCountry: origin.country,
        destCity: dest.city,
        destCountry: dest.country,
        distanceKm: r.distanceKm || 0,
      };

      const list = flightsByYearMap.get(year);
      if (list) list.push(item);
      else flightsByYearMap.set(year, [item]);
    }

    const flightsByYear: FlightsByYearGroup[] = Array.from(flightsByYearMap.entries())
      .map(([year, flights]) => {
        const sorted = [...flights].sort(
          (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
        );
        const totalFlightKm = sorted.reduce((sum, f) => sum + f.distanceKm, 0);
        return { year, flights: sorted, totalKm: totalFlightKm };
      })
      .sort((a, b) => b.year - a.year);

    const totalFlights = flightsByYear.reduce((sum, g) => sum + g.flights.length, 0);
    const totalFlightKm = flightsByYear.reduce((sum, g) => sum + g.totalKm, 0);
    const maxYearFlights = Math.max(1, ...flightsByYear.map((g) => g.flights.length));

    // Countries detected & first visited date
    const countryMap = new Map<
      string,
      {
        firstVisitedAt: string;
        firstVisitedMs: number;
        firstPlaceId: string;
        firstCity: string;
        cities: Set<string>;
        stopCount: number;
      }
    >();

    for (const p of dataset.places) {
      const country = p.country?.trim();
      if (!isValidCountry(country)) continue;
      const ms = new Date(p.startTime).getTime();
      const validMs = Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
      const existing = countryMap.get(country);
      if (!existing) {
        countryMap.set(country, {
          firstVisitedAt: p.startTime,
          firstVisitedMs: validMs,
          firstPlaceId: p.id,
          firstCity: p.city || p.name,
          cities: new Set(p.city ? [p.city] : []),
          stopCount: 1,
        });
      } else {
        existing.stopCount += 1;
        if (p.city) existing.cities.add(p.city);
        if (validMs < existing.firstVisitedMs) {
          existing.firstVisitedMs = validMs;
          existing.firstVisitedAt = p.startTime;
          existing.firstPlaceId = p.id;
          existing.firstCity = p.city || p.name;
        }
      }
    }

    const countriesVisited: CountryVisitSummary[] = Array.from(countryMap.entries()).map(
      ([country, info]) => ({
        country,
        firstVisitedAt: info.firstVisitedAt,
        firstVisitedMs: info.firstVisitedMs,
        firstPlaceId: info.firstPlaceId,
        firstCity: info.firstCity,
        cityCount: info.cities.size,
        stopCount: info.stopCount,
      })
    );

    return {
      countryCount: countries.size,
      cityCount: cities.size,
      totalKm,
      totalMiles: kmToMiles(totalKm),
      byYear,
      byMode,
      topPlaces,
      maxYearKm,
      maxModeKm,
      flightsByYear,
      totalFlights,
      totalFlightKm,
      maxYearFlights,
      countriesVisited,
    };
  }, [dataset, allRoutes]);

  const sortedCountries = useMemo(() => {
    return [...stats.countriesVisited].sort((a, b) =>
      countrySort === 'earliest'
        ? a.firstVisitedMs - b.firstVisitedMs
        : b.firstVisitedMs - a.firstVisitedMs
    );
  }, [stats.countriesVisited, countrySort]);

  // Fallback daily log derived from places if a cached dataset predates dailyLog
  const { calendarDailyLog, calendarHomeLocation } = useMemo(() => {
    if (allDailyLog && allDailyLog.length > 0) {
      return {
        calendarDailyLog: allDailyLog,
        calendarHomeLocation: homeLocation,
      };
    }
    if (dataset.places.length === 0) {
      return { calendarDailyLog: [] as DailyTravelEntry[], calendarHomeLocation: homeLocation };
    }

    let resolvedHome = homeLocation;
    if (!resolvedHome) {
      const counts = new Map<string, { score: number; lat: number; lng: number; city: string; country: string }>();
      for (const p of dataset.places) {
        const key = `${p.city}|${p.country}`;
        const prev = counts.get(key);
        if (prev) prev.score += p.visitCount || 1;
        else counts.set(key, { score: p.visitCount || 1, lat: p.lat, lng: p.lng, city: p.city, country: p.country });
      }
      let best: { score: number; lat: number; lng: number; city: string; country: string } | null = null;
      for (const item of counts.values()) {
        if (!best || item.score > best.score) best = item;
      }
      if (best) {
        resolvedHome = { lat: best.lat, lng: best.lng, city: best.city, country: best.country };
      }
    }

    if (!resolvedHome) {
      return { calendarDailyLog: [] as DailyTravelEntry[], calendarHomeLocation: undefined };
    }

    const byDay = new Map<string, DailyTravelEntry>();
    for (const p of dataset.places) {
      const date = p.startTime.slice(0, 10);
      if (date.length !== 10) continue;
      const distKm = Math.round(haversineKm(resolvedHome.lat, resolvedHome.lng, p.lat, p.lng) * 10) / 10;
      const existing = byDay.get(date);
      if (!existing || distKm > existing.maxDistanceFromHomeKm) {
        byDay.set(date, {
          date,
          maxDistanceFromHomeKm: distKm,
          farthestCity: p.city,
          farthestCountry: p.country,
          lat: p.lat,
          lng: p.lng,
          tripId: p.tripId,
        });
      }
    }

    return {
      calendarDailyLog: Array.from(byDay.values()).sort((a, b) =>
        a.date < b.date ? -1 : a.date > b.date ? 1 : 0
      ),
      calendarHomeLocation: resolvedHome,
    };
  }, [allDailyLog, homeLocation, dataset.places]);

  const toggleFlightYear = (year: number) => {
    setExpandedFlightYears((prev) => ({ ...prev, [year]: !prev[year] }));
  };

  const allFlightYearsExpanded =
    stats.flightsByYear.length > 0 &&
    stats.flightsByYear.every((g) => Boolean(expandedFlightYears[g.year]));

  const toggleAllFlightYears = () => {
    const nextVal = !allFlightYearsExpanded;
    const nextState: Record<number, boolean> = {};
    for (const g of stats.flightsByYear) {
      nextState[g.year] = nextVal;
    }
    setExpandedFlightYears(nextState);
  };

  return (
    <main className="flex-1 overflow-y-auto bg-[#F8F9FA]">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 py-10 space-y-10">
        {/* Header */}
        <div className="pb-8 border-b border-slate-200">
          <p className="text-xs font-medium text-slate-500">
            Source: {dataset.source.fileName} · {dataset.source.formatDetected}
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-slate-950 mt-1.5">
            Travel Ledger &amp; Archive
          </h1>
          <p className="text-sm text-slate-600 mt-2 max-w-2xl leading-relaxed">
            Distance logged, destinations visited, and year-by-year cadence distilled from Howard Chung’s Timeline records.
          </p>
        </div>

        {/* Full-Width 4-Column KPI Row */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
            <div className="text-xs font-medium text-slate-500">Total Distance</div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold text-slate-950 tabular-nums mt-2">
              {stats.totalMiles.toLocaleString()} mi
            </div>
            <div className="font-mono text-xs text-slate-500 tabular-nums mt-1">
              total distance recorded
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
            <div className="text-xs font-medium text-slate-500">Geographic Reach</div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold text-slate-950 tabular-nums mt-2">
              {stats.countryCount}
            </div>
            <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              {stats.countryCount === 1 ? 'country' : 'countries'} · {stats.cityCount} cities
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
            <div className="text-xs font-medium text-slate-500">Logged Stops</div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold text-slate-950 tabular-nums mt-2">
              {dataset.places.length.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              across {stats.cityCount} {stats.cityCount === 1 ? 'city' : 'cities'}
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
            <div className="text-xs font-medium text-slate-500">Journeys Logged</div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold text-slate-950 tabular-nums mt-2">
              {dataset.trips.length.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              {dataset.routes.length.toLocaleString()} route{' '}
              {dataset.routes.length === 1 ? 'leg' : 'legs'}
            </div>
          </div>
        </section>

        {/* Travel Calendar (GitHub-style daily distance grid) */}
        <TravelCalendar
          dailyLog={calendarDailyLog}
          homeLocation={calendarHomeLocation}
          onFocusTripOnMap={onFocusTripOnMap}
        />

        {/* Breakdown Split */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-7">
          {/* Year-by-Year Cadence */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
            <h2 className="font-editorial text-xl font-semibold text-slate-950">
              Distance by Year
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Annual travel footprint across trips and timeline stops.
            </p>

            {stats.byYear.length === 0 ? (
              <p className="text-xs text-slate-500 mt-6">
                No travel years recorded yet.
              </p>
            ) : (
              <div className="mt-6 space-y-4">
                {stats.byYear.map((row) => (
                  <div key={row.year} className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {row.year}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {row.trips} {row.trips === 1 ? 'trip' : 'trips'} · {row.places} stops ·{' '}
                        <strong className="text-slate-900 font-medium">
                          {formatDistance(row.km)}
                        </strong>
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1D4ED8] rounded-full"
                        style={{
                          width: `${Math.max(4, Math.round((row.km / stats.maxYearKm) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Transport Modes */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6">
            <h2 className="font-editorial text-xl font-semibold text-slate-950">
              Modes of Travel
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Breakdown of recorded activity segments and inter-city legs.
            </p>

            {stats.byMode.length === 0 ? (
              <p className="text-xs text-slate-500 mt-6">
                No route legs recorded in this dataset.
              </p>
            ) : (
              <div className="mt-6 space-y-4">
                {stats.byMode.map((row) => (
                  <div key={row.mode} className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        {MODE_LABELS[row.mode]}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {row.count} {row.count === 1 ? 'leg' : 'legs'} ·{' '}
                        <strong className="text-slate-900 font-medium">
                          {formatDistance(row.km)}
                        </strong>
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-800 rounded-full"
                        style={{
                          width: `${Math.max(4, Math.round((row.km / stats.maxModeKm) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Flights by Year Expandable Logbook */}
        <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-slate-950">
                Flights by Year
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {stats.totalFlights > 0 ? (
                  <>
                    <span className="font-mono tabular-nums text-slate-700 font-medium">
                      {stats.totalFlights.toLocaleString()}{' '}
                      {stats.totalFlights === 1 ? 'flight' : 'flights'}
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatDistance(stats.totalFlightKm)}
                    </span>{' '}
                    logged — select a year to view individual flight segments.
                  </>
                ) : (
                  'No flight segments recorded in the current selection.'
                )}
              </p>
            </div>
            {stats.flightsByYear.length > 0 && (
              <button
                type="button"
                onClick={toggleAllFlightYears}
                className="text-xs font-medium text-[#1D4ED8] hover:underline self-start sm:self-auto whitespace-nowrap"
              >
                {allFlightYearsExpanded ? 'Collapse all' : 'Expand all'}
              </button>
            )}
          </div>

          {stats.flightsByYear.length > 0 && (
            <div className="divide-y divide-slate-100">
              {stats.flightsByYear.map((group) => {
                const isExpanded = Boolean(expandedFlightYears[group.year]);
                const barPct = Math.max(
                  6,
                  Math.round((group.flights.length / stats.maxYearFlights) * 100)
                );

                return (
                  <div key={group.year}>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleFlightYear(group.year)}
                      className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {isExpanded ? (
                          <ChevronDown
                            className="w-4 h-4 text-slate-500 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <ChevronRight
                            className="w-4 h-4 text-slate-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-mono text-sm font-semibold text-slate-950 tabular-nums">
                          {group.year}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-600">
                          <Plane className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                          <span>
                            {group.flights.length}{' '}
                            {group.flights.length === 1 ? 'flight' : 'flights'}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="hidden sm:block w-28 md:w-40 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#1D4ED8] rounded-full"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-medium text-slate-900 tabular-nums w-24 text-right">
                          {formatDistance(group.totalKm)}
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="bg-slate-50/70 border-t border-slate-100 overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200/70 text-[11px] font-medium text-slate-500">
                              <th className="py-2.5 pl-12 pr-4">Date</th>
                              <th className="py-2.5 px-4">Flight Segment</th>
                              <th className="py-2.5 px-4">Trip</th>
                              <th className="py-2.5 pl-4 pr-6 text-right">Distance</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/60 text-xs">
                            {group.flights.map((flight) => (
                              <tr
                                key={flight.id}
                                className="hover:bg-white/80 transition-colors"
                              >
                                <td className="py-3 pl-12 pr-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                                  {formatShortDate(flight.startTime)}
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-1.5 font-medium text-slate-900">
                                    <span>{flight.originCity}</span>
                                    <ArrowRight
                                      className="w-3 h-3 text-slate-400 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>{flight.destCity}</span>
                                  </div>
                                  {flight.originCountry &&
                                    flight.destCountry &&
                                    flight.originCountry !== 'Global' &&
                                    flight.destCountry !== 'Global' &&
                                    (flight.originCountry !== flight.destCountry ||
                                      flight.originCountry !== 'United States') && (
                                      <div className="text-[11px] text-slate-500 mt-0.5">
                                        {flight.originCountry} → {flight.destCountry}
                                      </div>
                                    )}
                                </td>
                                <td className="py-3 px-4">
                                  <button
                                    type="button"
                                    onClick={() => onFocusTripOnMap(flight.tripId)}
                                    className="text-left text-slate-600 hover:text-[#1D4ED8] hover:underline transition-colors line-clamp-1"
                                  >
                                    {flight.tripTitle}
                                  </button>
                                </td>
                                <td className="py-3 pl-4 pr-6 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                                  {formatDistance(flight.distanceKm)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Countries Visited & First Visit Date */}
        <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-slate-950">
                Countries Visited
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {sortedCountries.length}{' '}
                {sortedCountries.length === 1 ? 'country' : 'countries'} detected, listed with when each was first visited.
              </p>
            </div>
            {sortedCountries.length > 1 && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setCountrySort('earliest')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    countrySort === 'earliest'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Earliest First
                </button>
                <button
                  type="button"
                  onClick={() => setCountrySort('newest')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    countrySort === 'newest'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Newest First
                </button>
              </div>
            )}
          </div>

          {sortedCountries.length === 0 ? (
            <p className="px-6 py-6 text-xs text-slate-500">
              No countries detected in the current selection.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Country</th>
                    <th className="py-3 px-4">First Visited</th>
                    <th className="py-3 px-4">First Location</th>
                    <th className="py-3 px-4 text-right">Cities · Stops</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {sortedCountries.map((row) => (
                    <tr
                      key={row.country}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-6 font-medium text-slate-900">
                        {row.country}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {formatShortDate(row.firstVisitedAt) || 'Date unknown'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        {row.firstCity}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {row.cityCount} {row.cityCount === 1 ? 'city' : 'cities'} ·{' '}
                        {row.stopCount} {row.stopCount === 1 ? 'stop' : 'stops'}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => onJumpToPlace(row.firstPlaceId)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap"
                        >
                          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Locate</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Most-Visited Stops Ledger */}
        <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-100">
            <h2 className="font-editorial text-xl font-semibold text-slate-950">
              Frequently Visited Stops
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any place to fly directly to its coordinates on the world map.
            </p>
          </div>
          {stats.topPlaces.length === 0 ? (
            <p className="px-6 py-6 text-xs text-slate-500">
              No stops recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Place</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4 text-right">Time Spent</th>
                    <th className="py-3 px-4 text-right">Visits</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {stats.topPlaces.map((place) => (
                    <tr key={place.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-6 font-medium text-slate-900">
                        {place.name}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 text-xs">
                        {[place.city, place.country]
                          .filter((v) => v && v !== 'Global')
                          .join(', ')}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {formatDuration(getPlaceDurationMinutes(place)) || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {place.visitCount}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => onJumpToPlace(place.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap"
                        >
                          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Locate</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
