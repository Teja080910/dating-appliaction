import { getCurrentLocation } from './geolocation';
import { reverseGeocodeCoordinates } from './reverseGeocode';

export interface ProfileLocation {
  latitude: number;
  longitude: number;
  city: string;
  state: string;
  country: string;
}

/**
 * Profile location should only be captured automatically for female profiles.
 */
export const shouldAutoFetchLocationForGender = (gender?: string | null): boolean => {
  const normalized = String(gender || '').toLowerCase().trim();
  return normalized.includes('woman') || normalized.includes('female');
};

/**
 * Resolves the device position (GPS, with an IP-based fallback when GPS is
 * unavailable or permission was denied) and enriches it with city/state/country.
 */
export const resolveProfileLocation = async (): Promise<ProfileLocation | null> => {
  try {
    const coords = await getCurrentLocation(true);
    const address = await reverseGeocodeCoordinates(coords.latitude, coords.longitude);

    return {
      latitude: coords.latitude,
      longitude: coords.longitude,
      city: address.city,
      state: address.state,
      country: address.country,
    };
  } catch (error) {
    console.warn('[profileLocation] Unable to resolve profile location:', error);
    return null;
  }
};
