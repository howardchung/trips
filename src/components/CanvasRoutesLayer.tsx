import { memo, useEffect, useMemo, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { TravelRoute } from '../types/travel';
import { latLngToMercator } from '../utils/mapClustering';

interface CanvasRoutesLayerProps {
  routes: TravelRoute[];
  tripColorById: Record<string, string>;
}

interface PreparedRoute {
  // Unwrapped normalized Web Mercator coordinates [mx0, my0, mx1, my1, ...]
  coords: Float64Array;
  minMx: number;
  maxMx: number;
  minMy: number;
  maxMy: number;
  spanM: number;
}

interface RouteBucket {
  color: string;
  isFlight: boolean;
  routes: PreparedRoute[];
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Computes spherical great-circle interpolation points between two lat/lng points
 * and returns unwrapped normalized Web Mercator coordinates [mx, my, ...].
 */
function buildGeodesicMercatorCoords(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): Float64Array {
  const phi1 = lat1 * DEG_TO_RAD;
  const lam1 = lng1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const lam2 = lng2 * DEG_TO_RAD;

  const x1 = Math.cos(phi1) * Math.cos(lam1);
  const y1 = Math.cos(phi1) * Math.sin(lam1);
  const z1 = Math.sin(phi1);

  const x2 = Math.cos(phi2) * Math.cos(lam2);
  const y2 = Math.cos(phi2) * Math.sin(lam2);
  const z2 = Math.sin(phi2);

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);

  const segments = omega < 0.05 ? 4 : Math.min(28, Math.max(10, Math.ceil(omega * 16)));
  const sinOmega = Math.sin(omega);
  const coords = new Float64Array((segments + 1) * 2);

  let prevMx = 0;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let lat: number;
    let lng: number;

    if (sinOmega < 1e-6) {
      lat = lat1 + (lat2 - lat1) * t;
      lng = lng1 + (lng2 - lng1) * t;
    } else {
      const a = Math.sin((1 - t) * omega) / sinOmega;
      const b = Math.sin(t * omega) / sinOmega;
      const x = a * x1 + b * x2;
      const y = a * y1 + b * y2;
      const z = a * z1 + b * z2;
      lat = Math.atan2(z, Math.hypot(x, y)) * RAD_TO_DEG;
      lng = Math.atan2(y, x) * RAD_TO_DEG;
    }

    let [mx, my] = latLngToMercator(lat, lng);
    if (i > 0) {
      // Unwrap across antimeridian so trans-Pacific arcs stay continuous
      while (mx - prevMx > 0.5) mx -= 1;
      while (mx - prevMx < -0.5) mx += 1;
    }
    prevMx = mx;
    coords[i * 2] = mx;
    coords[i * 2 + 1] = my;
  }

  return coords;
}

function buildLinearMercatorCoords(path: [number, number][]): Float64Array {
  const coords = new Float64Array(path.length * 2);
  let prevMx = 0;
  for (let i = 0; i < path.length; i++) {
    let [mx, my] = latLngToMercator(path[i][0], path[i][1]);
    if (i > 0) {
      while (mx - prevMx > 0.5) mx -= 1;
      while (mx - prevMx < -0.5) mx += 1;
    }
    prevMx = mx;
    coords[i * 2] = mx;
    coords[i * 2 + 1] = my;
  }
  return coords;
}

function prepareRouteBuckets(
  routes: TravelRoute[],
  tripColorById: Record<string, string>
): RouteBucket[] {
  const bucketMap = new Map<string, RouteBucket>();

  for (let i = 0; i < routes.length; i++) {
    const route = routes[i];
    if (route.path.length < 2) continue;

    const color = tripColorById[route.tripId] || '#1D4ED8';
    const isFlight = route.mode === 'flight';
    const key = `${isFlight ? 'f' : 'g'}:${color}`;

    const coords =
      isFlight && route.path.length === 2
        ? buildGeodesicMercatorCoords(
            route.path[0][0],
            route.path[0][1],
            route.path[1][0],
            route.path[1][1]
          )
        : buildLinearMercatorCoords(route.path);

    let minMx = Infinity;
    let maxMx = -Infinity;
    let minMy = Infinity;
    let maxMy = -Infinity;
    for (let j = 0; j < coords.length; j += 2) {
      const mx = coords[j];
      const my = coords[j + 1];
      if (mx < minMx) minMx = mx;
      if (mx > maxMx) maxMx = mx;
      if (my < minMy) minMy = my;
      if (my > maxMy) maxMy = my;
    }

    const prepared: PreparedRoute = {
      coords,
      minMx,
      maxMx,
      minMy,
      maxMy,
      spanM: Math.hypot(maxMx - minMx, maxMy - minMy),
    };

    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = { color, isFlight, routes: [] };
      bucketMap.set(key, bucket);
    }
    bucket.routes.push(prepared);
  }

  // Draw ground routes first, then dashed flight arcs on top
  return Array.from(bucketMap.values()).sort(
    (a, b) => Number(a.isFlight) - Number(b.isFlight)
  );
}

/**
 * Renders thousands of travel routes on a single hardware-friendly HTML5 Canvas
 * OverlayView instead of thousands of individual google.maps.Polyline instances.
 */
export const CanvasRoutesLayer = memo(function CanvasRoutesLayer({
  routes,
  tripColorById,
}: CanvasRoutesLayerProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');

  const buckets = useMemo(
    () => prepareRouteBuckets(routes, tripColorById),
    [routes, tripColorById]
  );

  const bucketsRef = useRef<RouteBucket[]>(buckets);
  bucketsRef.current = buckets;

  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!map || !mapsLib) return;

    let rafId = 0;
    const originLatLng = new google.maps.LatLng(0, 0);

    class RoutesCanvasOverlay extends mapsLib.OverlayView {
      private canvas: HTMLCanvasElement | null = null;
      private ctx: CanvasRenderingContext2D | null = null;

      onAdd() {
        const canvas = document.createElement('canvas');
        canvas.style.position = 'absolute';
        canvas.style.pointerEvents = 'none';
        canvas.style.top = '0';
        canvas.style.left = '0';
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');

        const panes = this.getPanes();
        if (panes?.overlayLayer) {
          panes.overlayLayer.appendChild(canvas);
        }
      }

      draw() {
        // Render synchronously inside draw() so the canvas stays locked to the
        // map pane's transform on the exact same frame during zoom/pan.
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        this.renderNow();
      }

      scheduleRender() {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          this.renderNow();
        });
      }

      renderNow() {
        const canvas = this.canvas;
        const ctx = this.ctx;
        const projection = this.getProjection();
        const currentMap = this.getMap() as google.maps.Map | null;
        if (!canvas || !ctx || !projection || !currentMap) return;

        const mapDiv = currentMap.getDiv();
        const width = mapDiv.clientWidth;
        const height = mapDiv.clientHeight;
        if (width <= 0 || height <= 0) return;

        // Use the projection's own world width so scale always matches
        // fromLatLngToDivPixel, even mid-zoom when map.getZoom() differs.
        const projectedWorldPx = projection.getWorldWidth();
        const zoom = currentMap.getZoom();
        const worldPx =
          projectedWorldPx > 0
            ? projectedWorldPx
            : zoom !== undefined
              ? 256 * Math.pow(2, zoom)
              : 0;
        if (worldPx <= 0) return;

        // Compute the viewport's top-left corner in overlayLayer div pixels
        // via the map center so it never clamps at the poles or wraps across
        // the antimeridian at low zoom levels.
        const refLatLng = currentMap.getCenter() ?? originLatLng;
        const refDivPx = projection.fromLatLngToDivPixel(refLatLng);
        const refContainerPx = projection.fromLatLngToContainerPixel(refLatLng);
        const originDivPx = projection.fromLatLngToDivPixel(originLatLng);
        if (!refDivPx || !refContainerPx || !originDivPx) return;

        const leftPx = Math.round(refDivPx.x - refContainerPx.x);
        const topPx = Math.round(refDivPx.y - refContainerPx.y);
        canvas.style.left = `${leftPx}px`;
        canvas.style.top = `${topPx}px`;

        // Cap DPR at 2 to keep mobile GPU fill-rate fast on 3x screens
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pixelW = Math.round(width * dpr);
        const pixelH = Math.round(height * dpr);
        if (canvas.width !== pixelW || canvas.height !== pixelH) {
          canvas.width = pixelW;
          canvas.height = pixelH;
          canvas.style.width = `${width}px`;
          canvas.style.height = `${height}px`;
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const activeBuckets = bucketsRef.current;
        if (activeBuckets.length === 0) return;

        const originX = originDivPx.x - leftPx;
        const originY = originDivPx.y - topPx;

        // Skip sub-pixel routes (< 1.5px total span) at low zoom levels
        const minSpanM = 1.5 / worldPx;
        const pad = 24;

        // Vertical viewport bounds in normalized Mercator space
        const viewMinMy = (0 - pad - originY) / worldPx + 0.5;
        const viewMaxMy = (height + pad - originY) / worldPx + 0.5;

        // Horizontal world wrap offsets visible in the viewport
        const minWrap = Math.floor((-pad - originX) / worldPx - 1.5);
        const maxWrap = Math.ceil((width + pad - originX) / worldPx + 1.5);

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (let b = 0; b < activeBuckets.length; b++) {
          const bucket = activeBuckets[b];
          ctx.strokeStyle = bucket.color;
          if (bucket.isFlight) {
            ctx.lineWidth = 2;
            ctx.globalAlpha = 0.72;
            ctx.setLineDash([5, 7]);
          } else {
            ctx.lineWidth = 3;
            ctx.globalAlpha = 0.82;
            ctx.setLineDash([]);
          }

          ctx.beginPath();
          let drewAny = false;

          const list = bucket.routes;
          for (let r = 0; r < list.length; r++) {
            const route = list[r];
            if (route.spanM < minSpanM) continue;
            if (route.maxMy < viewMinMy || route.minMy > viewMaxMy) continue;

            const coords = route.coords;
            const len = coords.length;

            for (let wrap = minWrap; wrap <= maxWrap; wrap++) {
              const offsetX = originX + (wrap - 0.5) * worldPx;
              const minX = offsetX + route.minMx * worldPx;
              const maxX = offsetX + route.maxMx * worldPx;
              if (maxX < -pad || minX > width + pad) continue;

              const offsetY = originY - 0.5 * worldPx;
              ctx.moveTo(
                offsetX + coords[0] * worldPx,
                offsetY + coords[1] * worldPx
              );
              for (let j = 2; j < len; j += 2) {
                ctx.lineTo(
                  offsetX + coords[j] * worldPx,
                  offsetY + coords[j + 1] * worldPx
                );
              }
              drewAny = true;
            }
          }

          if (drewAny) {
            ctx.stroke();
          }
        }

        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
      }

      onRemove() {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (this.canvas && this.canvas.parentNode) {
          this.canvas.parentNode.removeChild(this.canvas);
        }
        this.canvas = null;
        this.ctx = null;
      }
    }

    const overlay = new RoutesCanvasOverlay();
    overlay.setMap(map);
    redrawRef.current = () => overlay.scheduleRender();

    const idleListener = google.maps.event.addListener(map, 'idle', () => {
      overlay.draw();
    });
    const handleResize = () => overlay.scheduleRender();
    window.addEventListener('resize', handleResize);

    return () => {
      redrawRef.current = null;
      google.maps.event.removeListener(idleListener);
      window.removeEventListener('resize', handleResize);
      overlay.setMap(null);
    };
  }, [map, mapsLib]);

  // Redraw immediately when route data or colors change
  useEffect(() => {
    redrawRef.current?.();
  }, [buckets]);

  return null;
});
