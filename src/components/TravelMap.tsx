import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  MapMouseEvent,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  ChevronLeft,
  Edit3,
  Globe,
  Layers,
  MapPin,
  Maximize2,
  Plus,
  Route,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AtlasDataset,
  MapStyleId,
  PlaceCategory,
  PlaceVisit,
  TravelRoute,
  Trip,
} from '../types/travel';
import {
  formatCoords,
  formatDateRange,
  formatDistance,
  formatShortDate,
} from '../utils/formatters';

const GOOGLE_MAPS_API_KEY = (
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

const MAP_STYLE_OPTIONS: {
  id: MapStyleId;
  label: string;
  mapTypeId: 'roadmap' | 'terrain' | 'hybrid';
  colorScheme: 'LIGHT' | 'DARK';
}[] = [
  { id: 'roadmap', label: 'Map', mapTypeId: 'roadmap', colorScheme: 'LIGHT' },
  { id: 'terrain', label: 'Terrain', mapTypeId: 'terrain', colorScheme: 'LIGHT' },
  { id: 'hybrid', label: 'Satellite', mapTypeId: 'hybrid', colorScheme: 'DARK' },
  { id: 'dark', label: 'Dark', mapTypeId: 'roadmap', colorScheme: 'DARK' },
];

const CATEGORIES: { value: PlaceCategory; label: string }[] = [
  { value: 'landmark', label: 'Landmark' },
  { value: 'nature', label: 'Nature & Coast' },
  { value: 'neighborhood', label: 'Neighborhood' },
  { value: 'dining', label: 'Food & Tea' },
  { value: 'museum', label: 'Art & Museum' },
  { value: 'stay', label: 'Stay' },
  { value: 'transit', label: 'Transit Hub' },
  { value: 'other', label: 'Other' },
];

interface TravelMapProps {
  dataset: AtlasDataset;
  selectedTripId: string | null;
  selectedPlaceId: string | null;
  excludeSeattle: boolean;
  onToggleExcludeSeattle: (exclude: boolean) => void;
  longTripsOnly: boolean;
  onToggleLongTripsOnly: (onlyLong: boolean) => void;
  onSelectTrip: (tripId: string | null) => void;
  onSelectPlace: (placeId: string | null) => void;
  onUpdatePlace: (placeId: string, updates: Partial<PlaceVisit>) => void;
  onAddCustomPlace: (place: Omit<PlaceVisit, 'id'>) => void;
}

/**
 * Renders route polylines imperatively via Google Maps JS API (storing instances
 * in a ref so cleanup is deterministic and zero state loops occur).
 */
function RoutePolylinesLayer({
  routes,
  tripColorById,
}: {
  routes: TravelRoute[];
  tripColorById: Record<string, string>;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  const routesSignature = useMemo(
    () => routes.map((r) => `${r.id}:${r.mode}:${r.path.length}`).join('|'),
    [routes]
  );

  useEffect(() => {
    // Clear previous overlays
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || !mapsLib || routes.length === 0) return;

    const created: google.maps.Polyline[] = [];

    for (const route of routes) {
      if (route.path.length < 2) continue;
      const color = tripColorById[route.tripId] || '#1D4ED8';
      const isFlight = route.mode === 'flight';
      const path = route.path.map(([lat, lng]) => ({ lat, lng }));

      const polyline = new mapsLib.Polyline({
        map,
        path,
        geodesic: isFlight,
        strokeColor: color,
        strokeOpacity: isFlight ? 0 : 0.82,
        strokeWeight: isFlight ? 2 : 3,
        icons: isFlight
          ? [
              {
                icon: {
                  path: 'M 0,-1 0,1',
                  strokeOpacity: 0.72,
                  strokeColor: color,
                  scale: 2.5,
                },
                offset: '0',
                repeat: '12px',
              },
            ]
          : undefined,
      });

      created.push(polyline);
    }

    polylinesRef.current = created;

    return () => {
      created.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, mapsLib, routesSignature]);

  return null;
}

/**
 * Synchronizes Google Maps camera bounds, focus transitions, and cursor state.
 */
function MapCameraController({
  places,
  selectedPlace,
  selectedTripId,
  fitTrigger,
  isPinDropMode,
  datasetStamp,
}: {
  places: PlaceVisit[];
  selectedPlace?: PlaceVisit;
  selectedTripId: string | null;
  fitTrigger: number;
  isPinDropMode: boolean;
  datasetStamp: string;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');

  const placesKey = useMemo(
    () => places.map((p) => p.id).join(','),
    [places]
  );

  // Focus selected place smoothly
  useEffect(() => {
    if (!map || !selectedPlace) return;
    map.panTo({ lat: selectedPlace.lat, lng: selectedPlace.lng });
    const currentZoom = map.getZoom() ?? 3;
    if (currentZoom < 11) {
      map.setZoom(11);
    }
  }, [map, selectedPlace?.id, selectedPlace?.lat, selectedPlace?.lng]);

  // Fit bounds when trip filter, dataset, or Fit View changes
  useEffect(() => {
    if (!map || !coreLib || selectedPlace) return;
    if (places.length === 0) return;

    if (places.length === 1) {
      map.setCenter({ lat: places[0].lat, lng: places[0].lng });
      map.setZoom(11);
      return;
    }

    const bounds = new coreLib.LatLngBounds();
    places.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
    map.fitBounds(bounds, { top: 64, right: 64, bottom: 64, left: 64 });

    // Cap extreme zoom-in on tightly clustered points
    const listener = google.maps.event.addListenerOnce(map, 'idle', () => {
      const z = map.getZoom();
      const maxCap = selectedTripId ? 13 : 5;
      if (z !== undefined && z > maxCap) {
        map.setZoom(maxCap);
      }
    });

    return () => {
      google.maps.event.removeListener(listener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, coreLib, selectedTripId, fitTrigger, datasetStamp, placesKey, Boolean(selectedPlace)]);

  // Cursor hint when dropping a custom pin
  useEffect(() => {
    if (!map) return;
    map.setOptions({
      draggableCursor: isPinDropMode ? 'crosshair' : undefined,
    });
  }, [map, isPinDropMode]);

  return null;
}

/**
 * On-demand Places API (New) lookup button using Place.fetchFields() for
 * Google Timeline stops that include a Google placeId.
 */
function PlaceDetailsLookupButton({
  place,
  onResolved,
}: {
  place: PlaceVisit;
  onResolved: (updates: Partial<PlaceVisit>) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  if (!place.placeId) return null;

  const handleLookup = async () => {
    if (!placesLib || !place.placeId || loading) return;
    setLoading(true);
    setLookupError(null);
    try {
      const gPlace = new placesLib.Place({ id: place.placeId });
      await gPlace.fetchFields({
        fields: ['displayName', 'formattedAddress'],
      });
      const updates: Partial<PlaceVisit> = {};
      if (gPlace.formattedAddress) {
        updates.address = gPlace.formattedAddress;
      }
      if (
        gPlace.displayName &&
        (place.name.startsWith('Visited Stop') || place.name === 'New Custom Pin')
      ) {
        updates.name = gPlace.displayName;
      }
      if (Object.keys(updates).length > 0) {
        onResolved(updates);
      }
    } catch (err: unknown) {
      const errMsg = String(err || '');
      if (
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.includes('OVER_QUERY_LIMIT') ||
        errMsg.includes('QuotaExceeded') ||
        errMsg.includes('429')
      ) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setLookupError('Unable to fetch place details right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={handleLookup}
        disabled={loading || !placesLib}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline disabled:opacity-50"
      >
        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
        <span>
          {loading ? 'Fetching Google Place details...' : 'Look up official place name & address'}
        </span>
      </button>
      {lookupError && <p className="text-[11px] text-rose-600">{lookupError}</p>}
    </div>
  );
}

/**
 * Monitors Google Maps script load status and renders an actionable fallback
 * if authentication or loading fails.
 */
function MapStatusGuard({ children }: { children: React.ReactNode }) {
  const status = useApiLoadingStatus();

  if (
    status === APILoadingStatus.AUTH_FAILURE ||
    status === APILoadingStatus.FAILED
  ) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 p-6">
        <div className="max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm">
          <AlertCircle className="w-7 h-7 text-amber-600 mx-auto mb-3" aria-hidden="true" />
          <h3 className="font-editorial text-xl font-semibold text-slate-950">
            Unable to Load Google Maps
          </h3>
          <p className="text-xs text-slate-600 mt-2 leading-relaxed">
            Google Maps JavaScript API could not authenticate. Verify that your{' '}
            <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span> is valid, has Maps JavaScript API enabled, and allows this origin.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

function TravelMapInner({
  dataset,
  selectedTripId,
  selectedPlaceId,
  excludeSeattle,
  onToggleExcludeSeattle,
  longTripsOnly,
  onToggleLongTripsOnly,
  onSelectTrip,
  onSelectPlace,
  onUpdatePlace,
  onAddCustomPlace,
}: TravelMapProps) {

  const [mapStyle, setMapStyle] = useState<MapStyleId>('roadmap');
  const [showRoutes, setShowRoutes] = useState(true);
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 768 : true)
  );
  const [isEditingPlace, setIsEditingPlace] = useState(false);
  const [editName, setEditName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editCategory, setEditCategory] = useState<PlaceCategory>('landmark');
  const [isPinDropMode, setIsPinDropMode] = useState(false);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [hoveredPlaceId, setHoveredPlaceId] = useState<string | null>(null);

  const activeStyleConfig =
    MAP_STYLE_OPTIONS.find((s) => s.id === mapStyle) || MAP_STYLE_OPTIONS[0];

  const years = useMemo(() => {
    const set = new Set<string>();
    dataset.trips.forEach((t) => {
      const y = new Date(t.startDate).getFullYear();
      if (!Number.isNaN(y)) set.add(String(y));
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [dataset.trips]);

  const visibleTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dataset.trips.filter((t) => {
      if (selectedYear !== 'all') {
        const y = String(new Date(t.startDate).getFullYear());
        if (y !== selectedYear) return false;
      }
      if (!q) return true;
      const tripPlaces = dataset.places.filter((p) => p.tripId === t.id);
      return (
        t.title.toLowerCase().includes(q) ||
        t.country.toLowerCase().includes(q) ||
        t.region.toLowerCase().includes(q) ||
        tripPlaces.some(
          (p) =>
            p.name.toLowerCase().includes(q) || p.city.toLowerCase().includes(q)
        )
      );
    });
  }, [dataset.trips, dataset.places, selectedYear, searchQuery]);

  const visibleTripIds = useMemo(
    () => new Set(visibleTrips.map((t) => t.id)),
    [visibleTrips]
  );

  const activePlaces = useMemo(() => {
    if (selectedTripId) {
      return dataset.places.filter((p) => p.tripId === selectedTripId);
    }
    return dataset.places.filter((p) => visibleTripIds.has(p.tripId));
  }, [dataset.places, selectedTripId, visibleTripIds]);

  const activeRoutes = useMemo(() => {
    if (!showRoutes) return [];
    if (selectedTripId) {
      return dataset.routes.filter((r) => r.tripId === selectedTripId);
    }
    return dataset.routes.filter((r) => visibleTripIds.has(r.tripId));
  }, [dataset.routes, selectedTripId, visibleTripIds, showRoutes]);

  const tripColorById = useMemo(() => {
    const dict: Record<string, string> = {};
    for (const t of dataset.trips) {
      dict[t.id] = t.color;
    }
    return dict;
  }, [dataset.trips]);

  const selectedTrip: Trip | undefined = useMemo(
    () => dataset.trips.find((t) => t.id === selectedTripId),
    [dataset.trips, selectedTripId]
  );

  const selectedPlace: PlaceVisit | undefined = useMemo(
    () => dataset.places.find((p) => p.id === selectedPlaceId),
    [dataset.places, selectedPlaceId]
  );

  // Sync edit form when switching selected place
  useEffect(() => {
    setIsEditingPlace(false);
    if (selectedPlace) {
      setEditName(selectedPlace.name);
      setEditNotes(selectedPlace.notes || '');
      setEditCategory(selectedPlace.category);
    }
  }, [selectedPlace]);

  const handleMapClick = useCallback(
    (e: MapMouseEvent) => {
      if (!isPinDropMode) return;
      const latLng = e.detail.latLng;
      if (!latLng) return;

      const targetTripId = selectedTripId || dataset.trips[0]?.id;
      if (!targetTripId) return;
      const targetTrip = dataset.trips.find((t) => t.id === targetTripId);

      onAddCustomPlace({
        name: 'New Custom Pin',
        city: targetTrip?.region || 'Custom Location',
        country: targetTrip?.country || '',
        lat: Number(latLng.lat.toFixed(5)),
        lng: Number(latLng.lng.toFixed(5)),
        startTime: targetTrip?.startDate || new Date().toISOString(),
        endTime: targetTrip?.endDate || new Date().toISOString(),
        category: 'landmark',
        notes: 'Dropped manually on the map. Edit to add your memory or notes.',
        visitCount: 1,
        tripId: targetTripId,
      });
      setIsPinDropMode(false);
    },
    [isPinDropMode, selectedTripId, dataset.trips, onAddCustomPlace]
  );

  const handleSavePlaceEdit = () => {
    if (!selectedPlace) return;
    onUpdatePlace(selectedPlace.id, {
      name: editName.trim() || selectedPlace.name,
      notes: editNotes.trim(),
      category: editCategory,
    });
    setIsEditingPlace(false);
  };

  return (
    <div className="relative flex-1 flex min-h-0 overflow-hidden bg-[#F8F9FA]">
      {/* Left Editorial Drawer */}
      <aside
        className={`bg-white border-r border-slate-200 flex-col shrink-0 transition-all duration-200 z-20 ${
          sidebarOpen
            ? 'flex absolute inset-0 w-full md:static md:inset-auto md:w-[390px] lg:w-[420px]'
            : 'hidden md:flex md:w-0 md:overflow-hidden md:border-r-0'
        }`}
      >
        {/* Mobile Drawer Header Bar */}
        <div className="flex md:hidden items-center justify-between px-4 py-2.5 border-b border-slate-200/80 bg-slate-50/80 shrink-0">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {selectedPlace ? 'Place Details' : selectedTrip ? 'Trip Details' : 'Trips Index'}
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md shadow-xs hover:bg-slate-50"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>View Map</span>
          </button>
        </div>

        {/* Drawer Header */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-200/80 shrink-0">
          {selectedPlace ? (
            <button
              type="button"
              onClick={() => onSelectPlace(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-3 transition-colors whitespace-nowrap"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {selectedTrip ? `Back to ${selectedTrip.title}` : 'Back to all trips'}
              </span>
            </button>
          ) : selectedTrip ? (
            <button
              type="button"
              onClick={() => onSelectTrip(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-3 transition-colors whitespace-nowrap"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>All Trips ({visibleTrips.length})</span>
            </button>
          ) : null}

          {!selectedPlace && !selectedTrip && (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {dataset.trips.length}{' '}
                  {dataset.trips.length === 1 ? 'trip' : 'trips'}
                </span>
                <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                  {dataset.places.length}{' '}
                  {dataset.places.length === 1 ? 'place' : 'places'}
                </span>
              </div>

              {/* Search & Year Filter */}
              <div className="mt-3 space-y-2.5">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter cities, trips, or landmarks..."
                    className="w-full pl-9 pr-8 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1D4ED8] transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {years.length > 1 && (
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setSelectedYear('all')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        selectedYear === 'all'
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      All Years
                    </button>
                    {years.map((y) => (
                      <button
                        key={y}
                        type="button"
                        onClick={() => setSelectedYear(y)}
                        className={`px-2.5 py-1 text-xs font-mono tabular-nums font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          selectedYear === y
                            ? 'bg-white text-slate-950 shadow-xs'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        {y}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                    <span className="text-xs font-medium text-slate-600">
                      Hide Washington &amp; Oregon
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={excludeSeattle}
                      onClick={() => onToggleExcludeSeattle(!excludeSeattle)}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-1 ${
                        excludeSeattle ? 'bg-[#1D4ED8]' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                          excludeSeattle ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                    <span className="text-xs font-medium text-slate-600">
                      Over 1,000 miles only
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={longTripsOnly}
                      onClick={() => onToggleLongTripsOnly(!longTripsOnly)}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-1 ${
                        longTripsOnly ? 'bg-[#1D4ED8]' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                          longTripsOnly ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </label>
                </div>
              </div>
            </>
          )}

          {/* Selected Trip Header */}
          {selectedTrip && !selectedPlace && (
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: selectedTrip.color }}
                  aria-hidden="true"
                />
                {selectedTrip.country && selectedTrip.country !== 'Global' && (
                  <>
                    <span>{selectedTrip.country}</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span className="font-mono tabular-nums">
                  {formatDateRange(selectedTrip.startDate, selectedTrip.endDate)}
                </span>
              </div>
              <h2 className="font-editorial text-xl font-semibold text-slate-950 mt-1">
                {selectedTrip.title}
              </h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {selectedTrip.summary}
              </p>
              <div className="flex items-center justify-between gap-3 mt-4 pt-3 border-t border-slate-100">
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  {activePlaces.length} stops · {formatDistance(selectedTrip.totalDistanceKm)}
                </div>
              </div>
            </div>
          )}

          {/* Selected Place Header */}
          {selectedPlace && (
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-slate-500 truncate">
                  {[selectedPlace.city, selectedPlace.country]
                    .filter((v) => v && v !== 'Global')
                    .join(', ')}
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingPlace((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950 whitespace-nowrap shrink-0"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEditingPlace ? 'Cancel' : 'Edit'}</span>
                </button>
              </div>
              <h2 className="font-editorial text-xl font-semibold text-slate-950 mt-1">
                {selectedPlace.name}
              </h2>
              <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1.5">
                <span>{formatShortDate(selectedPlace.startTime)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {selectedPlace.visitCount}{' '}
                  {selectedPlace.visitCount === 1 ? 'visit' : 'visits'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{selectedPlace.category}</span>
              </div>
            </div>
          )}
        </div>

        {/* Drawer Scroll Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {selectedPlace ? (
            <div className="space-y-6">
              {isEditingPlace ? (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Place Title
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value as PlaceCategory)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#1D4ED8]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Field Notes &amp; Story
                    </label>
                    <textarea
                      rows={4}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="Write a memory from this stop..."
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSavePlaceEdit}
                      className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors"
                    >
                      Save Details
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingPlace(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-950 rounded-lg transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Coordinates & Address Block */}
                  <div className="space-y-2 pb-4 border-b border-slate-100">
                    <div className="font-mono text-xs text-slate-600 tabular-nums">
                      {formatCoords(selectedPlace.lat, selectedPlace.lng)}
                    </div>
                    {selectedPlace.address ? (
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {selectedPlace.address}
                      </p>
                    ) : (
                      GOOGLE_MAPS_API_KEY && (
                        <PlaceDetailsLookupButton
                          place={selectedPlace}
                          onResolved={(updates) => onUpdatePlace(selectedPlace.id, updates)}
                        />
                      )
                    )}
                    {selectedPlace.notes && (
                      <p className="text-sm text-slate-700 leading-relaxed pt-2">
                        {selectedPlace.notes}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : selectedTrip ? (
            /* Place list inside selected trip */
            <div className="divide-y divide-slate-100">
              {activePlaces.map((place, index) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => onSelectPlace(place.id)}
                  className="w-full py-3.5 flex items-start gap-3.5 text-left hover:bg-slate-50/80 -mx-2 px-2 rounded-lg transition-colors group"
                >
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-mono font-semibold text-white shrink-0 mt-0.5"
                    style={{ backgroundColor: selectedTrip.color }}
                  >
                    {index + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900 group-hover:text-[#1D4ED8] transition-colors truncate">
                      {place.name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                      <span className="truncate">{place.city}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatShortDate(place.startTime)}
                      </span>
                    </div>
                    {place.notes && (
                      <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                        {place.notes}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            /* Master Trips List */
            <div className="divide-y divide-slate-100">
              {visibleTrips.length === 0 ? (
                <div className="py-12 text-center">
                  <Globe className="w-7 h-7 text-slate-300 mx-auto mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-700">
                    {dataset.trips.length === 0
                      ? 'No timeline data loaded'
                      : 'No matching trips found'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {dataset.trips.length === 0
                      ? 'Add public/Timeline.json.gz to display trips on the map.'
                      : 'Try clearing your search or selecting All Years.'}
                  </p>
                </div>
              ) : (
                visibleTrips.map((trip) => {
                  const tripPlaces = dataset.places.filter((p) => p.tripId === trip.id);

                  return (
                    <button
                      key={trip.id}
                      type="button"
                      onClick={() => onSelectTrip(trip.id)}
                      className="w-full py-4 flex items-start text-left hover:bg-slate-50/80 -mx-2 px-2 rounded-lg transition-colors group"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: trip.color }}
                            aria-hidden="true"
                          />
                          {trip.country && trip.country !== 'Global' && (
                            <>
                              <span className="truncate max-w-[140px]">{trip.country}</span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span className="font-mono tabular-nums shrink-0">
                            {formatDateRange(trip.startDate, trip.endDate)}
                          </span>
                        </div>
                        <div className="font-editorial text-base font-semibold text-slate-900 group-hover:text-[#1D4ED8] transition-colors mt-0.5 line-clamp-2 leading-snug">
                          {trip.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 font-mono tabular-nums">
                          <span>{tripPlaces.length} places</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDistance(trip.totalDistanceKm)}</span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main Interactive Google Maps Canvas */}
      <div className="relative flex-1 min-w-0 h-full">
        {!GOOGLE_MAPS_API_KEY ? (
          <div className="w-full h-full flex items-center justify-center bg-[#EEF2F6] p-6">
            <div className="max-w-md bg-white border border-slate-200 rounded-2xl p-7 text-center shadow-sm space-y-3">
              <div className="w-11 h-11 rounded-xl bg-slate-100 text-[#1D4ED8] flex items-center justify-center mx-auto">
                <MapPin className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2 className="font-editorial text-2xl font-semibold text-slate-950">
                Google Maps API Key Required
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                This map is wired to the Google Maps JavaScript API via{' '}
                <span className="font-mono text-slate-800">VITE_GOOGLE_MAPS_API_KEY</span>.
                Enable Google Maps in your project settings or add your Google Maps Platform API key to environment secrets to display the interactive world map.
              </p>
              <p className="text-xs text-slate-500 pt-1">
                In the meantime, you can browse trips and inspect the travel ledger.
              </p>
            </div>
          </div>
        ) : (
          <MapStatusGuard>
            <GoogleMap
              className="w-full h-full"
              defaultCenter={{ lat: 32, lng: -20 }}
              defaultZoom={3}
              minZoom={2}
              mapId="DEMO_MAP_ID"
              mapTypeId={activeStyleConfig.mapTypeId}
              colorScheme={activeStyleConfig.colorScheme}
              gestureHandling="greedy"
              disableDefaultUI={true}
              zoomControl={true}
              streetViewControl={true}
              onClick={handleMapClick}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            >
              <MapCameraController
                places={activePlaces}
                selectedPlace={selectedPlace}
                selectedTripId={selectedTripId}
                fitTrigger={fitTrigger}
                isPinDropMode={isPinDropMode}
                datasetStamp={dataset.source.importedAt}
              />

              <RoutePolylinesLayer
                routes={activeRoutes}
                tripColorById={tripColorById}
              />

              {activePlaces.map((place, idx) => {
                const color = tripColorById[place.tripId] || '#1D4ED8';
                const isSelected = place.id === selectedPlaceId;
                const isHovered = place.id === hoveredPlaceId;

                return (
                  <AdvancedMarker
                    key={place.id}
                    position={{ lat: place.lat, lng: place.lng }}
                    title={`${place.name} · ${place.city}`}
                    zIndex={isSelected ? 1000 : isHovered ? 800 : 50}
                    onClick={() => {
                      onSelectPlace(place.id);
                      setSidebarOpen(true);
                    }}
                  >
                    <div
                      className="relative flex flex-col items-center cursor-pointer"
                      onMouseEnter={() => setHoveredPlaceId(place.id)}
                      onMouseLeave={() =>
                        setHoveredPlaceId((cur) => (cur === place.id ? null : cur))
                      }
                    >
                      {/* Clean Hover Label */}
                      {(isHovered || isSelected) && (
                        <div className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 bg-slate-950 text-white text-[11px] font-medium px-2.5 py-1 rounded-md shadow-lg whitespace-nowrap border border-white/10">
                          {place.name} · {place.city}
                        </div>
                      )}

                      <div
                        className={`atlas-marker-pin rounded-full flex items-center justify-center font-mono text-[11px] font-semibold text-white ${
                          isSelected ? 'is-selected w-8 h-8' : 'w-6.5 h-6.5'
                        }`}
                        style={{
                          backgroundColor: isSelected ? '#0F172A' : color,
                          border: '2.5px solid #FFFFFF',
                          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.3)',
                        }}
                      >
                        {idx + 1}
                      </div>
                    </div>
                  </AdvancedMarker>
                );
              })}
            </GoogleMap>
          </MapStatusGuard>
        )}

        {/* Floating Map Controls (Top Left) */}
        <div className="absolute top-3 left-3 right-3 md:top-4 md:left-4 md:right-auto z-10 flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="h-9 px-3 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-lg shadow-sm text-xs font-medium text-slate-800 hover:bg-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <MapPin className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
            <span>{sidebarOpen ? 'Hide Index' : 'Show Index'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectPlace(null);
              setFitTrigger((n) => n + 1);
            }}
            className="h-9 px-3 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-lg shadow-sm text-xs font-medium text-slate-800 hover:bg-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            title="Fit all visible markers"
          >
            <Maximize2 className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
            <span>Fit View</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRoutes((v) => !v)}
            className={`h-9 px-3 backdrop-blur-sm border rounded-lg shadow-sm text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showRoutes
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white/95 border-slate-200/90 text-slate-800 hover:bg-white'
            }`}
          >
            <Route className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showRoutes ? 'Routes On' : 'Routes Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPinDropMode((v) => !v)}
            className={`h-9 px-3 backdrop-blur-sm border rounded-lg shadow-sm text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              isPinDropMode
                ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                : 'bg-white/95 border-slate-200/90 text-slate-800 hover:bg-white'
            }`}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isPinDropMode ? 'Click Map to Drop Pin' : 'Add Pin'}</span>
          </button>
        </div>

        {/* Floating Map Type Switcher (Top Right) */}
        <div className="absolute top-4 right-4 z-10 hidden sm:flex items-center gap-1 p-1 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-lg shadow-sm">
          <Layers className="w-3.5 h-3.5 text-slate-400 ml-2 mr-1" aria-hidden="true" />
          {MAP_STYLE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMapStyle(opt.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mapStyle === opt.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Pin-Drop Instruction Banner */}
        {isPinDropMode && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 bg-slate-950 text-white px-4 py-2.5 rounded-lg shadow-lg text-xs font-medium flex items-center gap-3">
            <span>Click anywhere on the map to place a new memory pin.</span>
            <button
              type="button"
              onClick={() => setIsPinDropMode(false)}
              className="text-slate-300 hover:text-white underline"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function TravelMap(props: TravelMapProps) {
  if (!GOOGLE_MAPS_API_KEY) {
    return <TravelMapInner {...props} />;
  }

  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_API_KEY}
      libraries={['marker', 'places']}
      language="en"
      region="US"
    >
      <TravelMapInner {...props} />
    </APIProvider>
  );
}
