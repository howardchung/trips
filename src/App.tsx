/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { TopBar } from './components/TopBar';
import { TravelMap } from './components/TravelMap';
import { TripsView } from './components/TripsView';
import { StatsView } from './components/StatsView';
import {
  ActiveView,
  AtlasDataset,
  PlaceVisit,
  Trip,
} from './types/travel';
import {
  clearSavedAtlas,
  loadSavedAtlas,
  saveAtlas,
} from './utils/storage';
import { parseTimelineBlob } from './utils/timelineParser';
import {
  filterLongTrips,
  filterOutSeattle,
  reconcileAtlasLocations,
} from './utils/seattleFilter';

const EXCLUDE_SEATTLE_KEY = 'howard-atlas-exclude-seattle';
const LONG_TRIPS_ONLY_KEY = 'howard-atlas-long-trips-only';

const EMPTY_ATLAS: AtlasDataset = {
  source: {
    fileName: 'No timeline loaded',
    importedAt: '',
    formatDetected: 'Timeline.json.gz',
    rawSegmentCount: 0,
  },
  trips: [],
  places: [],
  routes: [],
};

export default function App() {
  const [dataset, setDataset] = useState<AtlasDataset>(EMPTY_ATLAS);
  const [hydrated, setHydrated] = useState(false);
  const [activeView, setActiveView] = useState<ActiveView>('map');
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [bootStatus, setBootStatus] = useState<string | null>(null);
  const [excludeSeattle, setExcludeSeattle] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(EXCLUDE_SEATTLE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [longTripsOnly, setLongTripsOnly] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(LONG_TRIPS_ONLY_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const displayDataset = useMemo(() => {
    let next = dataset;
    if (excludeSeattle) next = filterOutSeattle(next);
    if (longTripsOnly) next = filterLongTrips(next, 1000);
    return next;
  }, [dataset, excludeSeattle, longTripsOnly]);

  const handleToggleExcludeSeattle = useCallback((next: boolean) => {
    setExcludeSeattle(next);
    try {
      window.localStorage.setItem(EXCLUDE_SEATTLE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleToggleLongTripsOnly = useCallback((next: boolean) => {
    setLongTripsOnly(next);
    try {
      window.localStorage.setItem(LONG_TRIPS_ONLY_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Clear selection if hiding Seattle removes the active trip or place
  useEffect(() => {
    if (selectedTripId && !displayDataset.trips.some((t) => t.id === selectedTripId)) {
      setSelectedTripId(null);
    }
    if (selectedPlaceId && !displayDataset.places.some((p) => p.id === selectedPlaceId)) {
      setSelectedPlaceId(null);
    }
  }, [displayDataset.trips, displayDataset.places, selectedTripId, selectedPlaceId]);

  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Load saved dataset from IndexedDB and auto-load bundled public/Timeline.json.gz if present
  useEffect(() => {
    let cancelled = false;

    async function hydrateAtlas() {
      const rawSaved = await loadSavedAtlas();
      const isLegacySample = Boolean(
        rawSaved && (rawSaved.source as { isSample?: boolean } | undefined)?.isSample
      );
      if (isLegacySample) {
        await clearSavedAtlas();
      }
      const saved =
        !isLegacySample && rawSaved && rawSaved.trips && rawSaved.places
          ? reconcileAtlasLocations(rawSaved)
          : null;
      if (!cancelled && saved) {
        setDataset(saved);
      }

      try {
        let bundledFile: string | null = null;
        let bundledSignature: string | null = null;

        // Probe static public/Timeline.json.gz (or public/Timeline.gz) directly
        for (const candidate of ['Timeline.json.gz', 'Timeline.gz']) {
          const headRes = await fetch(`/${candidate}`, { method: 'HEAD' }).catch(() => null);
          const contentType = headRes?.headers.get('content-type') || '';
          if (headRes && headRes.ok && !contentType.includes('text/html')) {
            bundledFile = candidate;
            bundledSignature = `${candidate}:${headRes.headers.get('content-length') || ''}:${headRes.headers.get('last-modified') || ''}`;
            break;
          }
        }

        const needsBundledLoad =
          Boolean(bundledFile) &&
          (!saved ||
            (bundledSignature && saved.source.bundledSignature !== bundledSignature));

        if (needsBundledLoad && bundledFile && !cancelled) {
          setBootStatus(`Unpacking default ${bundledFile}...`);
          const gzRes = await fetch(`/${bundledFile}`);
          const contentType = gzRes.headers.get('content-type') || '';
          if (gzRes.ok && !contentType.includes('text/html')) {
            const blob = await gzRes.blob();
            const parsed = await parseTimelineBlob(blob, bundledFile, (p) => {
              if (!cancelled) setBootStatus(`${p.stage}: ${p.detail}`);
            });

            if (!cancelled) {
              setDataset({
                ...parsed,
                source: {
                  ...parsed.source,
                  fileName: `public/${bundledFile} (Default)`,
                  bundledSignature: bundledSignature || undefined,
                },
              });
            }
          }
        }
      } catch (err) {
        console.warn('Could not auto-load default Timeline.json.gz:', err);
      } finally {
        if (!cancelled) {
          setBootStatus(null);
          setHydrated(true);
        }
      }
    }

    hydrateAtlas();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist changes to IndexedDB after hydration
  useEffect(() => {
    if (!hydrated) return;
    if (dataset.trips.length === 0 && dataset.places.length === 0) return;
    saveAtlas(dataset);
  }, [dataset, hydrated]);

  const handleSelectView = useCallback((view: ActiveView) => {
    setActiveView(view);
  }, []);

  const handleFocusTripOnMap = useCallback((tripId: string) => {
    setSelectedTripId(tripId);
    setSelectedPlaceId(null);
    setActiveView('map');
  }, []);

  const handleJumpToPlaceOnMap = useCallback(
    (placeId: string) => {
      const place = dataset.places.find((p) => p.id === placeId);
      if (place) {
        setSelectedTripId(place.tripId);
        setSelectedPlaceId(place.id);
        setActiveView('map');
      }
    },
    [dataset.places]
  );

  const handleUpdatePlace = useCallback(
    (placeId: string, updates: Partial<PlaceVisit>) => {
      setDataset((prev) => ({
        ...prev,
        places: prev.places.map((p) =>
          p.id === placeId ? { ...p, ...updates } : p
        ),
      }));
      showNotice('Updated place details.');
    },
    [showNotice]
  );

  const handleAddCustomPlace = useCallback(
    (placeData: Omit<PlaceVisit, 'id'>) => {
      const id = `place-custom-${Date.now()}`;
      const created: PlaceVisit = { ...placeData, id };
      setDataset((prev) => ({
        ...prev,
        places: [...prev.places, created],
      }));
      setSelectedTripId(created.tripId);
      setSelectedPlaceId(id);
      showNotice('Added new custom pin to the map.');
    },
    [showNotice]
  );

  const handleUpdateTrip = useCallback(
    (tripId: string, updates: Partial<Trip>) => {
      setDataset((prev) => ({
        ...prev,
        trips: prev.trips.map((t) =>
          t.id === tripId ? { ...t, ...updates } : t
        ),
      }));
      showNotice('Saved trip changes.');
    },
    [showNotice]
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F8F9FA] text-slate-950">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm shrink-0">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <TopBar activeView={activeView} onSelectView={handleSelectView} />

      {activeView === 'map' && (
        <TravelMap
          dataset={displayDataset}
          selectedTripId={selectedTripId}
          selectedPlaceId={selectedPlaceId}
          excludeSeattle={excludeSeattle}
          onToggleExcludeSeattle={handleToggleExcludeSeattle}
          longTripsOnly={longTripsOnly}
          onToggleLongTripsOnly={handleToggleLongTripsOnly}
          onSelectTrip={(id) => {
            setSelectedTripId(id);
            setSelectedPlaceId(null);
          }}
          onSelectPlace={setSelectedPlaceId}
          onUpdatePlace={handleUpdatePlace}
          onAddCustomPlace={handleAddCustomPlace}
        />
      )}

      {activeView === 'trips' && (
        <TripsView
          dataset={displayDataset}
          excludeSeattle={excludeSeattle}
          onToggleExcludeSeattle={handleToggleExcludeSeattle}
          longTripsOnly={longTripsOnly}
          onToggleLongTripsOnly={handleToggleLongTripsOnly}
          onFocusTripOnMap={handleFocusTripOnMap}
          onUpdateTrip={handleUpdateTrip}
        />
      )}

      {activeView === 'stats' && (
        <StatsView
          dataset={displayDataset}
          allRoutes={dataset.routes}
          onJumpToPlace={handleJumpToPlaceOnMap}
          onFocusTripOnMap={handleFocusTripOnMap}
        />
      )}

      {/* Default Timeline.json.gz Unpacking Toast */}
      {bootStatus && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[900] bg-slate-950 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg border border-white/10"
        >
          {bootStatus}
        </div>
      )}

      {/* Quiet Editorial Toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-[900] bg-slate-950 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg border border-white/10"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
