export type TransportMode =
  | 'flight'
  | 'train'
  | 'drive'
  | 'walk'
  | 'ferry'
  | 'transit'
  | 'cycling'
  | 'other';

export type PlaceCategory =
  | 'landmark'
  | 'neighborhood'
  | 'dining'
  | 'nature'
  | 'stay'
  | 'transit'
  | 'museum'
  | 'other';

export type MapStyleId = 'roadmap' | 'terrain' | 'hybrid' | 'dark';

export type ActiveView = 'map' | 'stats';

export interface PlaceVisit {
  id: string;
  name: string;
  city: string;
  country: string;
  address?: string;
  lat: number;
  lng: number;
  startTime: string; // ISO string
  endTime: string; // ISO string
  durationMinutes?: number; // Summed dwell time across visits at this stop
  category: PlaceCategory;
  semanticType?: string;
  notes?: string;
  placeId?: string;
  visitCount: number;
  tripId: string;
}

export interface TravelRoute {
  id: string;
  tripId: string;
  mode: TransportMode;
  distanceKm: number;
  startTime: string;
  endTime: string;
  path: [number, number][]; // [lat, lng]
}

export interface Trip {
  id: string;
  title: string;
  region: string;
  country: string;
  startDate: string; // ISO date
  endDate: string; // ISO date
  summary: string;
  color: string;
  totalDistanceKm: number;
}

export interface TimelineSourceInfo {
  fileName: string;
  importedAt: string;
  formatDetected: string;
  rawSegmentCount: number;
  bundledSignature?: string;
  geoVersion?: number;
}

export interface HomeLocation {
  lat: number;
  lng: number;
  city: string;
  country: string;
}

export interface DailyTravelEntry {
  date: string; // Local calendar date YYYY-MM-DD
  maxDistanceFromHomeKm: number;
  farthestCity: string;
  farthestCountry: string;
  lat: number;
  lng: number;
  tripId?: string;
}

export interface AtlasDataset {
  source: TimelineSourceInfo;
  trips: Trip[];
  places: PlaceVisit[];
  routes: TravelRoute[];
  homeLocation?: HomeLocation;
  dailyLog?: DailyTravelEntry[];
}
