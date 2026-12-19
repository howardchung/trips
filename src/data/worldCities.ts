export interface WorldCityRef {
  city: string;
  region: string;
  country: string;
  lat: number;
  lng: number;
}

export const GEO_VERSION = 8;

/**
 * Built-in gazetteer of major global cities, hubs, and travel regions so
 * coordinate-only Google Timeline.json exports resolve instantly offline
 * without requiring an external geocoding API key.
 */
export const WORLD_CITIES: WorldCityRef[] = [
  // North America
  { city: 'San Francisco', region: 'California', country: 'United States', lat: 37.7749, lng: -122.4194 },
  { city: 'San Jose', region: 'California', country: 'United States', lat: 37.3382, lng: -121.8863 },
  { city: 'Oakland', region: 'California', country: 'United States', lat: 37.8044, lng: -122.2712 },
  { city: 'Los Angeles', region: 'California', country: 'United States', lat: 34.0522, lng: -118.2437 },
  { city: 'San Diego', region: 'California', country: 'United States', lat: 32.7157, lng: -117.1611 },
  { city: 'Sacramento', region: 'California', country: 'United States', lat: 38.5816, lng: -121.4944 },
  { city: 'Napa Valley', region: 'California', country: 'United States', lat: 38.5025, lng: -122.2654 },
  { city: 'Lake Tahoe', region: 'California', country: 'United States', lat: 39.0968, lng: -120.0324 },
  { city: 'Yosemite', region: 'California', country: 'United States', lat: 37.8651, lng: -119.5383 },
  { city: 'Monterey', region: 'California', country: 'United States', lat: 36.6002, lng: -121.8947 },
  { city: 'Santa Barbara', region: 'California', country: 'United States', lat: 34.4208, lng: -119.6982 },
  { city: 'Seattle', region: 'Washington', country: 'United States', lat: 47.6062, lng: -122.3321 },
  { city: 'Tacoma', region: 'Washington', country: 'United States', lat: 47.2529, lng: -122.4443 },
  { city: 'Olympia', region: 'Washington', country: 'United States', lat: 47.0379, lng: -122.9007 },
  { city: 'Everett', region: 'Washington', country: 'United States', lat: 47.979, lng: -122.2021 },
  { city: 'Bellingham', region: 'Washington', country: 'United States', lat: 48.7519, lng: -122.4787 },
  { city: 'Anacortes', region: 'Washington', country: 'United States', lat: 48.5126, lng: -122.6127 },
  { city: 'San Juan Islands', region: 'Washington', country: 'United States', lat: 48.5343, lng: -123.017 },
  { city: 'Whidbey Island', region: 'Washington', country: 'United States', lat: 48.2055, lng: -122.6819 },
  { city: 'Port Townsend', region: 'Washington', country: 'United States', lat: 48.117, lng: -122.7604 },
  { city: 'Port Angeles', region: 'Washington', country: 'United States', lat: 48.1181, lng: -123.4307 },
  { city: 'Olympic National Park', region: 'Washington', country: 'United States', lat: 47.8021, lng: -123.6044 },
  { city: 'Mount Rainier', region: 'Washington', country: 'United States', lat: 46.7865, lng: -121.7353 },
  { city: 'Leavenworth', region: 'Washington', country: 'United States', lat: 47.5962, lng: -120.6615 },
  { city: 'North Cascades', region: 'Washington', country: 'United States', lat: 48.7718, lng: -121.2985 },
  { city: 'Winthrop', region: 'Washington', country: 'United States', lat: 48.4779, lng: -120.1862 },
  { city: 'Chelan', region: 'Washington', country: 'United States', lat: 47.8409, lng: -120.0167 },
  { city: 'Yakima', region: 'Washington', country: 'United States', lat: 46.6021, lng: -120.5059 },
  { city: 'Walla Walla', region: 'Washington', country: 'United States', lat: 46.0646, lng: -118.343 },
  { city: 'Spokane', region: 'Washington', country: 'United States', lat: 47.6588, lng: -117.426 },
  { city: 'Long Beach', region: 'Washington', country: 'United States', lat: 46.3523, lng: -124.0543 },
  { city: 'Portland', region: 'Oregon', country: 'United States', lat: 45.5152, lng: -122.6784 },
  { city: 'Astoria', region: 'Oregon', country: 'United States', lat: 46.1879, lng: -123.8313 },
  { city: 'Cannon Beach', region: 'Oregon', country: 'United States', lat: 45.8918, lng: -123.9615 },
  { city: 'Hood River', region: 'Oregon', country: 'United States', lat: 45.7054, lng: -121.5215 },
  { city: 'Bend', region: 'Oregon', country: 'United States', lat: 44.0582, lng: -121.3153 },
  { city: 'Eugene', region: 'Oregon', country: 'United States', lat: 44.0521, lng: -123.0868 },
  { city: 'Crater Lake', region: 'Oregon', country: 'United States', lat: 42.9446, lng: -122.109 },
  { city: 'Las Vegas', region: 'Nevada', country: 'United States', lat: 36.1699, lng: -115.1398 },
  { city: 'Phoenix', region: 'Arizona', country: 'United States', lat: 33.4484, lng: -112.074 },
  { city: 'Denver', region: 'Colorado', country: 'United States', lat: 39.7392, lng: -104.9903 },
  { city: 'Salt Lake City', region: 'Utah', country: 'United States', lat: 40.7608, lng: -111.891 },
  { city: 'Austin', region: 'Texas', country: 'United States', lat: 30.2672, lng: -97.7431 },
  { city: 'Dallas', region: 'Texas', country: 'United States', lat: 32.7767, lng: -96.797 },
  { city: 'Houston', region: 'Texas', country: 'United States', lat: 29.7604, lng: -95.3698 },
  { city: 'Chicago', region: 'Illinois', country: 'United States', lat: 41.8781, lng: -87.6298 },
  { city: 'Minneapolis', region: 'Minnesota', country: 'United States', lat: 44.9778, lng: -93.265 },
  { city: 'New York', region: 'New York', country: 'United States', lat: 40.7128, lng: -74.006 },
  { city: 'Boston', region: 'Massachusetts', country: 'United States', lat: 42.3601, lng: -71.0589 },
  { city: 'Philadelphia', region: 'Pennsylvania', country: 'United States', lat: 39.9526, lng: -75.1652 },
  { city: 'Washington, D.C.', region: 'District of Columbia', country: 'United States', lat: 38.9072, lng: -77.0369 },
  { city: 'Atlanta', region: 'Georgia', country: 'United States', lat: 33.749, lng: -84.388 },
  { city: 'Miami', region: 'Florida', country: 'United States', lat: 25.7617, lng: -80.1918 },
  { city: 'Key West', region: 'Florida', country: 'United States', lat: 24.5551, lng: -81.78 },
  { city: 'Orlando', region: 'Florida', country: 'United States', lat: 28.5383, lng: -81.3792 },
  { city: 'New Orleans', region: 'Louisiana', country: 'United States', lat: 29.9511, lng: -90.0715 },
  { city: 'Nashville', region: 'Tennessee', country: 'United States', lat: 36.1627, lng: -86.7816 },
  { city: 'Raleigh', region: 'North Carolina', country: 'United States', lat: 35.7796, lng: -78.6382 },
  { city: 'Charlotte', region: 'North Carolina', country: 'United States', lat: 35.2271, lng: -80.8431 },
  { city: 'Kansas City', region: 'Missouri', country: 'United States', lat: 39.0997, lng: -94.5786 },
  { city: 'Omaha', region: 'Nebraska', country: 'United States', lat: 41.2565, lng: -95.9345 },
  { city: 'Wichita', region: 'Kansas', country: 'United States', lat: 37.6872, lng: -97.3301 },
  { city: 'Rapid City', region: 'South Dakota', country: 'United States', lat: 44.0805, lng: -103.231 },
  { city: 'Billings', region: 'Montana', country: 'United States', lat: 45.7833, lng: -108.5007 },
  { city: 'Bozeman', region: 'Montana', country: 'United States', lat: 45.677, lng: -111.0429 },
  { city: 'Albuquerque', region: 'New Mexico', country: 'United States', lat: 35.0844, lng: -106.6504 },
  { city: 'Carlsbad', region: 'New Mexico', country: 'United States', lat: 32.4207, lng: -104.2288 },
  { city: 'El Paso', region: 'Texas', country: 'United States', lat: 31.7619, lng: -106.485 },
  { city: 'Big Bend', region: 'Texas', country: 'United States', lat: 29.2498, lng: -103.2502 },
  { city: 'Honolulu', region: 'Hawaii', country: 'United States', lat: 21.3069, lng: -157.8583 },
  { city: 'Maui', region: 'Hawaii', country: 'United States', lat: 20.7984, lng: -156.3319 },
  { city: 'Kauai', region: 'Hawaii', country: 'United States', lat: 22.0964, lng: -159.5261 },
  { city: 'Anchorage', region: 'Alaska', country: 'United States', lat: 61.2181, lng: -149.9003 },
  { city: 'Fairbanks', region: 'Alaska', country: 'United States', lat: 64.8378, lng: -147.7164 },
  { city: 'Kotzebue', region: 'Alaska', country: 'United States', lat: 66.8983, lng: -162.5967 },
  { city: 'Juneau', region: 'Alaska', country: 'United States', lat: 58.3019, lng: -134.4197 },
  { city: 'Skagway', region: 'Alaska', country: 'United States', lat: 59.4583, lng: -135.3139 },
  { city: 'Ketchikan', region: 'Alaska', country: 'United States', lat: 55.3422, lng: -131.6461 },
  { city: 'San Juan', region: 'Puerto Rico', country: 'United States', lat: 18.4655, lng: -66.1057 },
  { city: 'St. Thomas', region: 'U.S. Virgin Islands', country: 'United States', lat: 18.3381, lng: -64.8941 },
  { city: 'St. John', region: 'U.S. Virgin Islands', country: 'United States', lat: 18.3368, lng: -64.7281 },
  { city: 'Pago Pago', region: 'American Samoa', country: 'United States', lat: -14.2756, lng: -170.702 },
  { city: 'Apia', region: 'Upolu', country: 'Samoa', lat: -13.8333, lng: -171.7667 },
  // Bahamas & Caribbean
  { city: 'Nassau', region: 'New Providence', country: 'The Bahamas', lat: 25.0443, lng: -77.3504 },
  { city: 'Freeport', region: 'Grand Bahama', country: 'The Bahamas', lat: 26.5285, lng: -78.6966 },
  { city: 'Exuma', region: 'Exuma', country: 'The Bahamas', lat: 23.5162, lng: -75.7866 },
  { city: 'Havana', region: 'La Habana', country: 'Cuba', lat: 23.1136, lng: -82.3666 },
  { city: 'Kingston', region: 'Surrey', country: 'Jamaica', lat: 17.9714, lng: -76.7936 },
  { city: 'Montego Bay', region: 'Cornwall', country: 'Jamaica', lat: 18.4762, lng: -77.8939 },
  { city: 'Santo Domingo', region: 'Distrito Nacional', country: 'Dominican Republic', lat: 18.4861, lng: -69.9312 },
  { city: 'Punta Cana', region: 'La Altagracia', country: 'Dominican Republic', lat: 18.5601, lng: -68.3725 },
  { city: 'Port-au-Prince', region: 'Ouest', country: 'Haiti', lat: 18.5944, lng: -72.3074 },
  { city: 'Grand Cayman', region: 'Cayman Islands', country: 'Cayman Islands', lat: 19.2869, lng: -81.3674 },
  { city: 'Providenciales', region: 'Turks and Caicos', country: 'Turks and Caicos', lat: 21.7738, lng: -72.2659 },
  { city: 'Philipsburg', region: 'Sint Maarten', country: 'Sint Maarten', lat: 18.0296, lng: -63.0458 },
  { city: 'St. John’s', region: 'Antigua', country: 'Antigua and Barbuda', lat: 17.1175, lng: -61.8456 },
  { city: 'Castries', region: 'Saint Lucia', country: 'Saint Lucia', lat: 14.0101, lng: -60.9875 },
  { city: 'Bridgetown', region: 'Saint Michael', country: 'Barbados', lat: 13.0969, lng: -59.6145 },
  { city: 'St. George’s', region: 'Saint George', country: 'Grenada', lat: 12.0561, lng: -61.7488 },
  { city: 'Port of Spain', region: 'Trinidad', country: 'Trinidad and Tobago', lat: 10.6596, lng: -61.5089 },
  { city: 'Oranjestad', region: 'Aruba', country: 'Aruba', lat: 12.5092, lng: -70.0086 },
  { city: 'Willemstad', region: 'Curaçao', country: 'Curaçao', lat: 12.1696, lng: -68.99 },
  { city: 'Hamilton', region: 'Bermuda', country: 'Bermuda', lat: 32.2949, lng: -64.7814 },
  { city: 'Vancouver', region: 'British Columbia', country: 'Canada', lat: 49.2827, lng: -123.1207 },
  { city: 'Victoria', region: 'British Columbia', country: 'Canada', lat: 48.4284, lng: -123.3656 },
  { city: 'Whistler', region: 'British Columbia', country: 'Canada', lat: 50.1163, lng: -122.9574 },
  { city: 'Tofino', region: 'British Columbia', country: 'Canada', lat: 49.153, lng: -125.9066 },
  { city: 'Kelowna', region: 'British Columbia', country: 'Canada', lat: 49.888, lng: -119.496 },
  { city: 'Banff', region: 'Alberta', country: 'Canada', lat: 51.1784, lng: -115.5708 },
  { city: 'Calgary', region: 'Alberta', country: 'Canada', lat: 51.0447, lng: -114.0719 },
  { city: 'Thunder Bay', region: 'Ontario', country: 'Canada', lat: 48.3809, lng: -89.2477 },
  { city: 'Toronto', region: 'Ontario', country: 'Canada', lat: 43.6532, lng: -79.3832 },
  { city: 'Montreal', region: 'Quebec', country: 'Canada', lat: 45.5017, lng: -73.5673 },
  { city: 'Quebec City', region: 'Quebec', country: 'Canada', lat: 46.8139, lng: -71.208 },
  { city: 'Mexico City', region: 'CDMX', country: 'Mexico', lat: 19.4326, lng: -99.1332 },
  { city: 'Cancún', region: 'Quintana Roo', country: 'Mexico', lat: 21.1619, lng: -86.8515 },
  { city: 'Oaxaca', region: 'Oaxaca', country: 'Mexico', lat: 17.0732, lng: -96.7266 },
  { city: 'Cabo San Lucas', region: 'Baja California Sur', country: 'Mexico', lat: 22.8905, lng: -109.9167 },
  { city: 'San José', region: 'Central Valley', country: 'Costa Rica', lat: 9.9281, lng: -84.0907 },

  // Europe
  { city: 'London', region: 'England', country: 'United Kingdom', lat: 51.5072, lng: -0.1276 },
  { city: 'Edinburgh', region: 'Scotland', country: 'United Kingdom', lat: 55.9533, lng: -3.1883 },
  { city: 'Dublin', region: 'Leinster', country: 'Ireland', lat: 53.3498, lng: -6.2603 },
  { city: 'Reykjavík', region: 'Capital Region', country: 'Iceland', lat: 64.1466, lng: -21.9426 },
  { city: 'Vík', region: 'South Iceland', country: 'Iceland', lat: 63.4186, lng: -19.006 },
  { city: 'Paris', region: 'Île-de-France', country: 'France', lat: 48.8566, lng: 2.3522 },
  { city: 'Nice', region: 'Côte d’Azur', country: 'France', lat: 43.7102, lng: 7.262 },
  { city: 'Lyon', region: 'Auvergne-Rhône-Alpes', country: 'France', lat: 45.764, lng: 4.8357 },
  { city: 'Amsterdam', region: 'North Holland', country: 'Netherlands', lat: 52.3676, lng: 4.9041 },
  { city: 'Brussels', region: 'Brussels', country: 'Belgium', lat: 50.8503, lng: 4.3517 },
  { city: 'Lisbon', region: 'Lisbon', country: 'Portugal', lat: 38.7223, lng: -9.1393 },
  { city: 'Porto', region: 'Norte', country: 'Portugal', lat: 41.1579, lng: -8.6291 },
  { city: 'Madrid', region: 'Madrid', country: 'Spain', lat: 40.4168, lng: -3.7038 },
  { city: 'Barcelona', region: 'Catalonia', country: 'Spain', lat: 41.3874, lng: 2.1686 },
  { city: 'Seville', region: 'Andalusia', country: 'Spain', lat: 37.3891, lng: -5.9845 },
  { city: 'Zurich', region: 'Zurich', country: 'Switzerland', lat: 47.3769, lng: 8.5417 },
  { city: 'Geneva', region: 'Geneva', country: 'Switzerland', lat: 46.2044, lng: 6.1432 },
  { city: 'Interlaken', region: 'Bernese Oberland', country: 'Switzerland', lat: 46.6863, lng: 7.8632 },
  { city: 'Rome', region: 'Lazio', country: 'Italy', lat: 41.9028, lng: 12.4964 },
  { city: 'Florence', region: 'Tuscany', country: 'Italy', lat: 43.7696, lng: 11.2558 },
  { city: 'Venice', region: 'Veneto', country: 'Italy', lat: 45.4408, lng: 12.3155 },
  { city: 'Milan', region: 'Lombardy', country: 'Italy', lat: 45.4642, lng: 9.19 },
  { city: 'Naples', region: 'Campania', country: 'Italy', lat: 40.8518, lng: 14.2681 },
  { city: 'Berlin', region: 'Berlin', country: 'Germany', lat: 52.52, lng: 13.405 },
  { city: 'Munich', region: 'Bavaria', country: 'Germany', lat: 48.1351, lng: 11.582 },
  { city: 'Frankfurt', region: 'Hesse', country: 'Germany', lat: 50.1109, lng: 8.6821 },
  { city: 'Vienna', region: 'Vienna', country: 'Austria', lat: 48.2082, lng: 16.3738 },
  { city: 'Prague', region: 'Bohemia', country: 'Czechia', lat: 50.0755, lng: 14.4378 },
  { city: 'Budapest', region: 'Central Hungary', country: 'Hungary', lat: 47.4979, lng: 19.0402 },
  { city: 'Copenhagen', region: 'Capital Region', country: 'Denmark', lat: 55.6761, lng: 12.5683 },
  { city: 'Stockholm', region: 'Stockholm', country: 'Sweden', lat: 59.3293, lng: 18.0686 },
  { city: 'Oslo', region: 'Eastern Norway', country: 'Norway', lat: 59.9139, lng: 10.7522 },
  { city: 'Bergen', region: 'Vestland', country: 'Norway', lat: 60.3913, lng: 5.3221 },
  { city: 'Helsinki', region: 'Uusimaa', country: 'Finland', lat: 60.1699, lng: 24.9384 },
  { city: 'Athens', region: 'Attica', country: 'Greece', lat: 37.9838, lng: 23.7275 },
  { city: 'Santorini', region: 'Cyclades', country: 'Greece', lat: 36.3932, lng: 25.4615 },
  { city: 'Dubrovnik', region: 'Dalmatia', country: 'Croatia', lat: 42.6507, lng: 18.0944 },
  { city: 'Istanbul', region: 'Marmara', country: 'Turkey', lat: 41.0082, lng: 28.9784 },

  // Asia & Oceania
  { city: 'Tokyo', region: 'Kanto', country: 'Japan', lat: 35.6762, lng: 139.6503 },
  { city: 'Kyoto', region: 'Kansai', country: 'Japan', lat: 35.0116, lng: 135.7681 },
  { city: 'Osaka', region: 'Kansai', country: 'Japan', lat: 34.6937, lng: 135.5023 },
  { city: 'Sapporo', region: 'Hokkaido', country: 'Japan', lat: 43.0618, lng: 141.3545 },
  { city: 'Fukuoka', region: 'Kyushu', country: 'Japan', lat: 33.5902, lng: 130.4017 },
  { city: 'Okinawa', region: 'Ryukyu', country: 'Japan', lat: 26.2124, lng: 127.6809 },
  { city: 'Seoul', region: 'Seoul', country: 'South Korea', lat: 37.5665, lng: 126.978 },
  { city: 'Busan', region: 'Yeongnam', country: 'South Korea', lat: 35.1796, lng: 129.0756 },
  { city: 'Jeju', region: 'Jeju Island', country: 'South Korea', lat: 33.4996, lng: 126.5312 },
  { city: 'Taipei', region: 'Northern Taiwan', country: 'Taiwan', lat: 25.033, lng: 121.5654 },
  { city: 'Taichung', region: 'Central Taiwan', country: 'Taiwan', lat: 24.1477, lng: 120.6736 },
  { city: 'Kaohsiung', region: 'Southern Taiwan', country: 'Taiwan', lat: 22.6273, lng: 120.3014 },
  { city: 'Hong Kong', region: 'Hong Kong', country: 'Hong Kong', lat: 22.3193, lng: 114.1694 },
  { city: 'Macau', region: 'Macau', country: 'Macau', lat: 22.1987, lng: 113.5439 },
  { city: 'Shanghai', region: 'East China', country: 'China', lat: 31.2304, lng: 121.4737 },
  { city: 'Beijing', region: 'North China', country: 'China', lat: 39.9042, lng: 116.4074 },
  { city: 'Shenzhen', region: 'Guangdong', country: 'China', lat: 22.5431, lng: 114.0579 },
  { city: 'Guangzhou', region: 'Guangdong', country: 'China', lat: 23.1291, lng: 113.2644 },
  { city: 'Chengdu', region: 'Sichuan', country: 'China', lat: 30.5728, lng: 104.0668 },
  { city: 'Singapore', region: 'Singapore', country: 'Singapore', lat: 1.3521, lng: 103.8198 },
  { city: 'Bangkok', region: 'Central Thailand', country: 'Thailand', lat: 13.7563, lng: 100.5018 },
  { city: 'Chiang Mai', region: 'Northern Thailand', country: 'Thailand', lat: 18.7883, lng: 98.9853 },
  { city: 'Phuket', region: 'Southern Thailand', country: 'Thailand', lat: 7.8804, lng: 98.3923 },
  { city: 'Hanoi', region: 'Northern Vietnam', country: 'Vietnam', lat: 21.0278, lng: 105.8342 },
  { city: 'Ho Chi Minh City', region: 'Southern Vietnam', country: 'Vietnam', lat: 10.8231, lng: 106.6297 },
  { city: 'Da Nang', region: 'Central Vietnam', country: 'Vietnam', lat: 16.0544, lng: 108.2022 },
  { city: 'Kuala Lumpur', region: 'Peninsular Malaysia', country: 'Malaysia', lat: 3.139, lng: 101.6869 },
  { city: 'Bali', region: 'Lesser Sunda Islands', country: 'Indonesia', lat: -8.4095, lng: 115.1889 },
  { city: 'Jakarta', region: 'Java', country: 'Indonesia', lat: -6.2088, lng: 106.8456 },
  { city: 'Manila', region: 'Luzon', country: 'Philippines', lat: 14.5995, lng: 120.9842 },
  { city: 'Mumbai', region: 'Maharashtra', country: 'India', lat: 19.076, lng: 72.8777 },
  { city: 'New Delhi', region: 'Delhi', country: 'India', lat: 28.6139, lng: 77.209 },
  { city: 'Bengaluru', region: 'Karnataka', country: 'India', lat: 12.9716, lng: 77.5946 },
  { city: 'Dubai', region: 'Dubai', country: 'UAE', lat: 25.2048, lng: 55.2708 },
  { city: 'Doha', region: 'Doha', country: 'Qatar', lat: 25.2854, lng: 51.531 },
  { city: 'Sydney', region: 'New South Wales', country: 'Australia', lat: -33.8688, lng: 151.2093 },
  { city: 'Melbourne', region: 'Victoria', country: 'Australia', lat: -37.8136, lng: 144.9631 },
  { city: 'Brisbane', region: 'Queensland', country: 'Australia', lat: -27.4705, lng: 153.026 },
  { city: 'Auckland', region: 'North Island', country: 'New Zealand', lat: -36.8485, lng: 174.7633 },
  { city: 'Queenstown', region: 'South Island', country: 'New Zealand', lat: -45.0312, lng: 168.6626 },

  // South America & Africa
  { city: 'Lima', region: 'Lima', country: 'Peru', lat: -12.0464, lng: -77.0428 },
  { city: 'Cusco', region: 'Andes', country: 'Peru', lat: -13.5319, lng: -71.9675 },
  { city: 'Bogotá', region: 'Cundinamarca', country: 'Colombia', lat: 4.711, lng: -74.0721 },
  { city: 'Medellín', region: 'Antioquia', country: 'Colombia', lat: 6.2442, lng: -75.5812 },
  { city: 'Santiago', region: 'Metropolitan', country: 'Chile', lat: -33.4489, lng: -70.6693 },
  { city: 'Buenos Aires', region: 'Buenos Aires', country: 'Argentina', lat: -34.6037, lng: -58.3816 },
  { city: 'Rio de Janeiro', region: 'Rio de Janeiro', country: 'Brazil', lat: -22.9068, lng: -43.1729 },
  { city: 'São Paulo', region: 'São Paulo', country: 'Brazil', lat: -23.5505, lng: -46.6333 },
  { city: 'Cape Town', region: 'Western Cape', country: 'South Africa', lat: -33.9249, lng: 18.4241 },
  { city: 'Marrakech', region: 'Marrakech-Safi', country: 'Morocco', lat: 31.6295, lng: -7.9811 },
  { city: 'Cairo', region: 'Lower Egypt', country: 'Egypt', lat: 30.0444, lng: 31.2357 },
  { city: 'Nairobi', region: 'Nairobi', country: 'Kenya', lat: -1.2921, lng: 36.8219 },
];

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Strictly-monotonic west-to-east waypoints along the US–Canada maritime and
 * land border in the Pacific Northwest (Strait of Juan de Fuca -> Haro Strait
 * -> Boundary Pass -> 49th parallel). North of this curve is Canada; south is
 * the United States.
 */
const PNW_BORDER_POINTS: [number, number][] = [
  [-126.0, 48.5],
  [-124.73, 48.495],
  [-123.75, 48.295],
  [-123.35, 48.27],
  [-123.21, 48.42],
  [-123.19, 48.68],
  [-123.03, 48.83],
  [-122.76, 49.0],
  [-116.5, 49.0],
];

export function getPNWBorderCountry(
  lat: number,
  lng: number
): 'United States' | 'Canada' | null {
  if (lat < 45.5 || lat > 51.5 || lng < -126.0 || lng > -116.5) {
    return null;
  }

  for (let i = 0; i < PNW_BORDER_POINTS.length - 1; i++) {
    const [lng1, lat1] = PNW_BORDER_POINTS[i];
    const [lng2, lat2] = PNW_BORDER_POINTS[i + 1];
    if (lng >= lng1 && lng <= lng2) {
      const t = lng2 === lng1 ? 0 : (lng - lng1) / (lng2 - lng1);
      const borderLat = lat1 + t * (lat2 - lat1);
      return lat >= borderLat ? 'Canada' : 'United States';
    }
  }

  return lat >= 49.0 ? 'Canada' : 'United States';
}

/**
 * Approximate territorial perimeter of Vatican City (enclave inside Rome),
 * listed as [lat, lng] vertices in clockwise order. Checked before nearest-city
 * lookup so stops inside Vatican City resolve to Vatican City without pulling
 * nearby Rome neighborhoods (Prati, Borgo, Fiumicino, etc.) away from Italy.
 */
const VATICAN_CITY_POLYGON: [number, number][] = [
  [41.9002, 12.447],
  [41.9035, 12.4457],
  [41.9068, 12.4475],
  [41.9074, 12.4538],
  [41.9066, 12.4573],
  [41.9035, 12.4576],
  [41.9022, 12.4584],
  [41.9009, 12.4575],
  [41.9002, 12.4525],
];

export function isInsideVaticanCity(lat: number, lng: number): boolean {
  // Fast bounding-box reject
  if (lat < 41.9002 || lat > 41.9074 || lng < 12.4457 || lng > 12.4584) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = VATICAN_CITY_POLYGON.length - 1; i < VATICAN_CITY_POLYGON.length; j = i++) {
    const [latI, lngI] = VATICAN_CITY_POLYGON[i];
    const [latJ, lngJ] = VATICAN_CITY_POLYGON[j];
    const intersects =
      lngI > lng !== lngJ > lng &&
      lat < ((latJ - latI) * (lng - lngI)) / (lngJ - lngI) + latI;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function resolveNearestCity(lat: number, lng: number): {
  city: string;
  region: string;
  country: string;
  distanceKm: number;
} {
  if (isInsideVaticanCity(lat, lng)) {
    return {
      city: 'Vatican City',
      region: 'Vatican City',
      country: 'Vatican City',
      distanceKm: haversineKm(lat, lng, 41.9029, 12.4534),
    };
  }

  const forcedCountry = getPNWBorderCountry(lat, lng);

  let best = WORLD_CITIES[0];
  let bestDist = Infinity;

  for (const ref of WORLD_CITIES) {
    if (forcedCountry && ref.country !== forcedCountry) continue;
    const d = haversineKm(lat, lng, ref.lat, ref.lng);
    if (d < bestDist) {
      bestDist = d;
      best = ref;
    }
  }

  if (bestDist <= 140) {
    return {
      city: best.city,
      region: best.region,
      country: best.country,
      distanceKm: bestDist,
    };
  }

  if (bestDist <= 550) {
    return {
      city: `Near ${best.city}`,
      region: best.region,
      country: best.country,
      distanceKm: bestDist,
    };
  }

  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return {
    city: `${Math.abs(lat).toFixed(2)}°${ns}, ${Math.abs(lng).toFixed(2)}°${ew}`,
    region: '',
    country: '',
    distanceKm: bestDist,
  };
}
