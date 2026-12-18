import { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { AtlasDataset, Trip } from '../types/travel';
import { formatDateRange, formatDistance } from '../utils/formatters';

interface TripsViewProps {
  dataset: AtlasDataset;
  excludeSeattle: boolean;
  onToggleExcludeSeattle: (exclude: boolean) => void;
  longTripsOnly: boolean;
  onToggleLongTripsOnly: (onlyLong: boolean) => void;
  onFocusTripOnMap: (tripId: string) => void;
  onUpdateTrip: (tripId: string, updates: Partial<Trip>) => void;
}

export function TripsView({
  dataset,
  excludeSeattle,
  onToggleExcludeSeattle,
  longTripsOnly,
  onToggleLongTripsOnly,
  onFocusTripOnMap,
  onUpdateTrip,
}: TripsViewProps) {
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSummary, setEditSummary] = useState('');

  const years = useMemo(() => {
    const set = new Set<string>();
    dataset.trips.forEach((t) => {
      const y = new Date(t.startDate).getFullYear();
      if (!Number.isNaN(y)) set.add(String(y));
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [dataset.trips]);

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.trips.filter((t) => {
      if (yearFilter !== 'all') {
        if (String(new Date(t.startDate).getFullYear()) !== yearFilter) return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.country.toLowerCase().includes(q) ||
        t.region.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q)
      );
    });
  }, [dataset.trips, search, yearFilter]);

  const startEditing = (trip: Trip) => {
    setEditingTripId(trip.id);
    setEditTitle(trip.title);
    setEditSummary(trip.summary);
  };

  const commitEdit = (tripId: string) => {
    onUpdateTrip(tripId, {
      title: editTitle.trim() || 'Untitled Journey',
      summary: editSummary.trim(),
    });
    setEditingTripId(null);
  };

  return (
    <main className="flex-1 overflow-y-auto bg-[#F8F9FA]">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 py-10">
        {/* Editorial Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Chronological Travelogue · {dataset.trips.length}{' '}
              {dataset.trips.length === 1 ? 'journey' : 'journeys'}
            </p>
            <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-slate-950 mt-1.5">
              Trips &amp; Journeys
            </h1>
            <p className="text-sm text-slate-600 mt-2 max-w-2xl leading-relaxed">
              Every multi-day trip automatically grouped from location history, paired with its stops and mileage.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search trips or countries..."
                className="w-full sm:w-60 pl-9 pr-8 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {years.length > 1 && (
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setYearFilter('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    yearFilter === 'all'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  All
                </button>
                {years.map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => setYearFilter(y)}
                    className={`px-3 py-1.5 text-xs font-mono tabular-nums font-medium rounded-md transition-colors whitespace-nowrap ${
                      yearFilter === y
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    {y}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={excludeSeattle}
              aria-label="Hide Washington and Oregon"
              onClick={() => onToggleExcludeSeattle(!excludeSeattle)}
              className="inline-flex items-center justify-between sm:justify-start gap-2.5 px-3 py-2 bg-white border border-slate-200 hover:border-slate-300 rounded-lg text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <span>Hide WA &amp; OR</span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                  excludeSeattle ? 'bg-[#1D4ED8]' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform ${
                    excludeSeattle ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={longTripsOnly}
              aria-label="Only show trips over 1,000 miles"
              onClick={() => onToggleLongTripsOnly(!longTripsOnly)}
              className="inline-flex items-center justify-between sm:justify-start gap-2.5 px-3 py-2 bg-white border border-slate-200 hover:border-slate-300 rounded-lg text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <span>1,000+ mi</span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                  longTripsOnly ? 'bg-[#1D4ED8]' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform ${
                    longTripsOnly ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        {/* Trips Grid */}
        {filteredTrips.length === 0 ? (
          <div className="py-20 text-center">
            <p className="font-editorial text-xl text-slate-800">
              {dataset.trips.length === 0
                ? 'No timeline data loaded'
                : 'No trips match this filter'}
            </p>
            <p className="text-sm text-slate-500 mt-1">
              {dataset.trips.length === 0
                ? 'Add public/Timeline.json.gz to populate Howard Chung’s travelogue.'
                : 'Reset your search query or select All Years to view the full archive.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 mt-8">
            {filteredTrips.map((trip) => {
              const places = dataset.places.filter((p) => p.tripId === trip.id);
              const isEditing = editingTripId === trip.id;
              const locationLabel =
                trip.region && trip.country && trip.region !== trip.country
                  ? `${trip.region}, ${trip.country}`
                  : trip.country || trip.region;

              return (
                <article
                  key={trip.id}
                  className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col transition-shadow hover:shadow-md"
                >
                  {/* Body */}
                  <div className="p-6 flex-1 flex flex-col">
                    {isEditing ? (
                      <div className="space-y-3 flex-1">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full px-3 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                        />
                        <textarea
                          rows={3}
                          value={editSummary}
                          onChange={(e) => setEditSummary(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => commitEdit(trip.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTripId(null)}
                            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: trip.color }}
                              aria-hidden="true"
                            />
                            <span className="truncate font-medium text-slate-600">
                              {locationLabel}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => startEditing(trip)}
                            aria-label={`Edit ${trip.title}`}
                            className="p-1.5 -mr-1.5 text-slate-400 hover:text-slate-900 rounded-md transition-colors shrink-0"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onFocusTripOnMap(trip.id)}
                          className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded-sm"
                        >
                          <h2 className="font-editorial text-xl font-semibold text-slate-950 group-hover:text-[#1D4ED8] transition-colors leading-snug">
                            {trip.title}
                          </h2>
                        </button>

                        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                          <span>{formatDateRange(trip.startDate, trip.endDate)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{places.length} places</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDistance(trip.totalDistanceKm)}</span>
                        </div>

                        <p className="text-sm text-slate-600 mt-3 leading-relaxed line-clamp-3 flex-1">
                          {trip.summary}
                        </p>

                        {/* Clean Footer Actions */}
                        <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => onFocusTripOnMap(trip.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 hover:text-[#1D4ED8] transition-colors whitespace-nowrap"
                          >
                            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Explore on Map</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
