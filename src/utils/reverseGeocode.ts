export interface ReverseGeocodedLocation {
  city: string;
  state: string;
  country: string;
}

interface FallbackCity {
  name: string;
  state: string;
  country: string;
  lat: number;
  lng: number;
}

// Known landmark cities used when every reverse-geocoding provider is
// unreachable. The closest one to the device position gives a sensible
// city/country instead of leaving the profile location empty.
const FALLBACK_CITIES: FallbackCity[] = [
  { name: 'Udayapura', state: 'Karnataka', country: 'India', lat: 12.7937, lng: 77.5085 },
  { name: 'Bengaluru', state: 'Karnataka', country: 'India', lat: 12.9716, lng: 77.5946 },
  { name: 'Mumbai', state: 'Maharashtra', country: 'India', lat: 19.076, lng: 72.8777 },
  { name: 'Delhi', state: 'Delhi', country: 'India', lat: 28.7041, lng: 77.1025 },
  { name: 'Hyderabad', state: 'Telangana', country: 'India', lat: 17.385, lng: 78.4867 },
  { name: 'Chennai', state: 'Tamil Nadu', country: 'India', lat: 13.0827, lng: 80.2707 },
  { name: 'Kolkata', state: 'West Bengal', country: 'India', lat: 22.5726, lng: 88.3639 },
  { name: 'Pune', state: 'Maharashtra', country: 'India', lat: 18.5204, lng: 73.8567 },
  { name: 'London', state: 'England', country: 'United Kingdom', lat: 51.5074, lng: -0.1278 },
  { name: 'New York', state: 'NY', country: 'United States', lat: 40.7128, lng: -74.006 },
  { name: 'Dubai', state: 'Dubai', country: 'United Arab Emirates', lat: 25.2048, lng: 55.2708 },
];

const calculateDistanceKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

export const findNearestFallbackCity = (lat: number, lng: number): FallbackCity => {
  let nearest = FALLBACK_CITIES[0];
  let minDistance = Infinity;

  for (const city of FALLBACK_CITIES) {
    const distance = calculateDistanceKm(lat, lng, city.lat, city.lng);
    if (distance < minDistance) {
      minDistance = distance;
      nearest = city;
    }
  }

  return nearest;
};

const fetchJsonWithTimeout = async (
  url: string,
  timeoutMs: number,
  headers?: Record<string, string>,
): Promise<any | null> => {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...(controller ? { signal: controller.signal } : {}),
      ...(headers ? { headers } : {}),
    });
    if (!res.ok) {
      return null;
    }
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

export const reverseGeocodeCoordinates = async (
  lat: number,
  lng: number,
): Promise<ReverseGeocodedLocation> => {
  // 1. BigDataCloud client reverse geocoding (fast, no API key, mobile friendly)
  const bigDataCloud = await fetchJsonWithTimeout(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
    4000,
  );
  if (bigDataCloud) {
    const city =
      bigDataCloud.city ||
      bigDataCloud.locality ||
      bigDataCloud.localityInfo?.administrative?.[2]?.name ||
      bigDataCloud.localityInfo?.administrative?.[1]?.name ||
      '';
    if (city) {
      return {
        city,
        country: bigDataCloud.countryName || 'India',
        state: bigDataCloud.principalSubdivision || '',
      };
    }
  }

  // 2. Nominatim reverse geocoding
  const nominatim = await fetchJsonWithTimeout(
    `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=14&addressdetails=1`,
    4000,
    { 'User-Agent': 'AdorelleApp/1.0' },
  );
  const address = nominatim?.address;
  if (address) {
    const city =
      address.suburb ||
      address.village ||
      address.town ||
      address.city ||
      address.county ||
      address.state_district ||
      '';
    if (city) {
      return {
        city,
        country: address.country || 'India',
        state: address.state || '',
      };
    }
  }

  // 3. Photon reverse geocoding
  const photon = await fetchJsonWithTimeout(
    `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`,
    3000,
  );
  const props = photon?.features?.[0]?.properties;
  if (props) {
    const city = props.name || props.city || props.district || '';
    if (city) {
      return {
        city,
        country: props.country || 'India',
        state: props.state || '',
      };
    }
  }

  // 4. Nearest landmark city
  const nearest = findNearestFallbackCity(lat, lng);
  return {
    city: nearest.name,
    state: nearest.state,
    country: nearest.country,
  };
};
