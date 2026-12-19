import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { AdvancedMarker, useMap } from '@vis.gl/react-google-maps';
import { PlaceVisit } from '../types/travel';
import { formatDuration, getPlaceDurationMinutes } from '../utils/formatters';
import {
  ClusterMarkerItem,
  SingleMarkerItem,
  ViewportBounds,
  buildClusteredMarkers,
  indexPlacesForMap,
} from '../utils/mapClustering';

interface PlaceMarkersLayerProps {
  places: PlaceVisit[];
  selectedPlaceId: string | null;
  selectedTripId: string | null;
  tripColorById: Record<string, string>;
  onSelectPlace: (placeId: string) => void;
}

const SinglePlacePin = memo(function SinglePlacePin({
  item,
  color,
  isSelected,
  onSelect,
}: {
  item: SingleMarkerItem;
  color: string;
  isSelected: boolean;
  onSelect: (placeId: string) => void;
}) {
  const position = useMemo(
    () => ({ lat: item.lat, lng: item.lng }),
    [item.lat, item.lng]
  );

  const handleClick = useCallback(() => {
    onSelect(item.place.id);
  }, [onSelect, item.place.id]);

  const durationLabel = formatDuration(getPlaceDurationMinutes(item.place));
  const pinLabel = durationLabel
    ? `${item.place.name} · ${item.place.city} · ${durationLabel}`
    : `${item.place.name} · ${item.place.city}`;

  return (
    <AdvancedMarker
      position={position}
      title={pinLabel}
      zIndex={isSelected ? 1000 : 50}
      onClick={handleClick}
    >
      <div className="group relative flex flex-col items-center cursor-pointer">
        {/* Hover/Selected Label — pure CSS hover on desktop, zero React re-renders */}
        <div
          className={`pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 bg-slate-950 text-white text-[11px] font-medium px-2.5 py-1 rounded-md shadow-md whitespace-nowrap border border-white/10 ${
            isSelected ? 'block' : 'hidden md:group-hover:block'
          }`}
        >
          {pinLabel}
        </div>

        <div
          className={`atlas-marker-pin rounded-full flex items-center justify-center font-mono text-[11px] font-semibold text-white ${
            isSelected ? 'is-selected w-8 h-8' : 'w-6.5 h-6.5'
          }`}
          style={{
            backgroundColor: isSelected ? '#0F172A' : color,
            border: '2px solid #FFFFFF',
            boxShadow: '0 2px 6px rgba(15, 23, 42, 0.28)',
          }}
        >
          {item.originalIndex + 1}
        </div>
      </div>
    </AdvancedMarker>
  );
});

const ClusterPin = memo(function ClusterPin({
  item,
  onClick,
}: {
  item: ClusterMarkerItem;
  onClick: (item: ClusterMarkerItem) => void;
}) {
  const position = useMemo(
    () => ({ lat: item.lat, lng: item.lng }),
    [item.lat, item.lng]
  );

  const handleClick = useCallback(() => {
    onClick(item);
  }, [onClick, item]);

  const sizeClass =
    item.count >= 100
      ? 'w-10 h-10 text-xs'
      : item.count >= 10
        ? 'w-9 h-9 text-[11px]'
        : 'w-8 h-8 text-[11px]';

  return (
    <AdvancedMarker
      position={position}
      title={`${item.count} places — click to zoom in`}
      zIndex={200}
      onClick={handleClick}
    >
      <div
        className={`atlas-marker-pin rounded-full flex items-center justify-center font-mono font-semibold text-white cursor-pointer select-none ${sizeClass}`}
        style={{
          backgroundColor: item.color,
          border: '2.5px solid #FFFFFF',
          boxShadow: '0 2px 8px rgba(15, 23, 42, 0.32)',
        }}
      >
        {item.count}
      </div>
    </AdvancedMarker>
  );
});

export const PlaceMarkersLayer = memo(function PlaceMarkersLayer({
  places,
  selectedPlaceId,
  selectedTripId,
  tripColorById,
  onSelectPlace,
}: PlaceMarkersLayerProps) {
  const map = useMap();
  const [viewport, setViewport] = useState<{
    bounds: ViewportBounds | null;
    zoom: number;
  }>({ bounds: null, zoom: 3 });

  const indexedPlaces = useMemo(() => indexPlacesForMap(places), [places]);

  useEffect(() => {
    if (!map) return;

    const syncViewport = () => {
      const z = map.getZoom();
      const b = map.getBounds();
      if (z === undefined) return;

      let nextBounds: ViewportBounds | null = null;
      if (b) {
        const ne = b.getNorthEast();
        const sw = b.getSouthWest();
        nextBounds = {
          north: ne.lat(),
          south: sw.lat(),
          east: ne.lng(),
          west: sw.lng(),
        };
      }

      setViewport((prev) => {
        if (
          prev.zoom === z &&
          prev.bounds &&
          nextBounds &&
          Math.abs(prev.bounds.north - nextBounds.north) < 1e-4 &&
          Math.abs(prev.bounds.south - nextBounds.south) < 1e-4 &&
          Math.abs(prev.bounds.east - nextBounds.east) < 1e-4 &&
          Math.abs(prev.bounds.west - nextBounds.west) < 1e-4
        ) {
          return prev;
        }
        return { bounds: nextBounds, zoom: z };
      });
    };

    syncViewport();
    const idleListener = google.maps.event.addListener(map, 'idle', syncViewport);

    return () => {
      google.maps.event.removeListener(idleListener);
    };
  }, [map]);

  const handleClusterClick = useCallback(
    (cluster: ClusterMarkerItem) => {
      if (!map) return;
      const currentZoom = map.getZoom() ?? 3;
      const latSpan = cluster.bounds.north - cluster.bounds.south;
      const lngSpan = Math.abs(cluster.bounds.east - cluster.bounds.west);

      if (latSpan > 0.001 || lngSpan > 0.001) {
        map.fitBounds(cluster.bounds, 64);
        google.maps.event.addListenerOnce(map, 'idle', () => {
          const nextZoom = map.getZoom() ?? currentZoom;
          if (nextZoom <= currentZoom) {
            map.setZoom(Math.min(16, currentZoom + 2));
          }
        });
      } else {
        map.panTo({ lat: cluster.lat, lng: cluster.lng });
        map.setZoom(Math.min(16, currentZoom + 2));
      }
    },
    [map]
  );

  const markerItems = useMemo(() => {
    const isNarrow =
      typeof window !== 'undefined' && window.innerWidth < 768;
    return buildClusteredMarkers(
      indexedPlaces,
      viewport.bounds,
      viewport.zoom,
      selectedPlaceId,
      tripColorById,
      {
        clusterRadiusPx: isNarrow ? 54 : 44,
        maxClusterZoom: 15,
        disableClusteringWhenFew: Boolean(selectedTripId),
      }
    );
  }, [
    indexedPlaces,
    viewport.bounds,
    viewport.zoom,
    selectedPlaceId,
    tripColorById,
    selectedTripId,
  ]);

  return (
    <>
      {markerItems.map((item) =>
        item.kind === 'cluster' ? (
          <ClusterPin
            key={item.id}
            item={item}
            onClick={handleClusterClick}
          />
        ) : (
          <SinglePlacePin
            key={item.id}
            item={item}
            color={tripColorById[item.place.tripId] || '#1D4ED8'}
            isSelected={item.place.id === selectedPlaceId}
            onSelect={onSelectPlace}
          />
        )
      )}
    </>
  );
});
