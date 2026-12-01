import Geolocation from 'react-native-geolocation-service';
import { PermissionsAndroid, Platform } from 'react-native';

export const DEFAULT_LOCATION = { latitude: 12.7937, longitude: 77.5085 };

const fetchJsonWithTimeout = async (url: string, timeoutMs = 5000): Promise<any | null> => {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), timeoutMs);

  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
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

export const checkLocationPermission = async (): Promise<boolean> => {
  if (Platform.OS === 'ios') {
    return true;
  }

  if (Platform.OS === 'android') {
    try {
      const fine = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      const coarse = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      );
      return fine || coarse;
    } catch {
      return false;
    }
  }
  return true;
};

export const requestLocationPermission = async () => {
  if (Platform.OS === 'ios') {
    try {
      const auth = await Geolocation.requestAuthorization('whenInUse');
      return auth === 'granted';
    } catch {
      return false;
    }
  }

  if (Platform.OS === 'android') {
    try {
      const alreadyGranted = await checkLocationPermission();
      if (alreadyGranted) {
        return true;
      }

      const granted = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      ]);

      const fineGranted =
        granted[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] ===
        PermissionsAndroid.RESULTS.GRANTED;
      const coarseGranted =
        granted[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] ===
        PermissionsAndroid.RESULTS.GRANTED;

      return fineGranted || coarseGranted;
    } catch (err) {
      console.warn('Location permission request error:', err);
      return false;
    }
  }
  return false;
};

const fetchIpLocation = async (): Promise<{ latitude: number; longitude: number } | null> => {
  const data = await fetchJsonWithTimeout(
    'https://api.bigdatacloud.net/data/reverse-geocode-client',
  );
  if (data) {
    const lat = Number(data?.latitude);
    const lng = Number(data?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      return { latitude: lat, longitude: lng };
    }
  }

  const fallbackData = await fetchJsonWithTimeout('https://ipapi.co/json/');
  if (fallbackData) {
    const lat = Number(fallbackData?.latitude);
    const lng = Number(fallbackData?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      return { latitude: lat, longitude: lng };
    }
  }

  return null;
};

export const getBestEffortLocation = async (
  promptUser = false
): Promise<{ latitude: number; longitude: number } | null> => {
  if (promptUser) {
    const granted = await requestLocationPermission().catch(() => false);
    // If the user denied GPS access, skip the native providers entirely and
    // resolve the position from the request's IP address instead.
    if (!granted) {
      return fetchIpLocation();
    }
  }

  // 1. Try GPS with High Accuracy
  const tryHighAccuracy = (): Promise<{ latitude: number; longitude: number }> => {
    return new Promise((resolve, reject) => {
      Geolocation.getCurrentPosition(
        (position: any) => {
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
        },
        (error: any) => {
          reject(error);
        },
        {
          enableHighAccuracy: true,
          timeout: promptUser ? 8000 : 4000,
          maximumAge: 10000,
          showLocationDialog: promptUser,
          forceRequestLocation: promptUser,
        }
      );
    });
  };

  // 2. Try Coarse / Network Location (works indoors and on WiFi)
  const tryLowAccuracy = (): Promise<{ latitude: number; longitude: number }> => {
    return new Promise((resolve, reject) => {
      Geolocation.getCurrentPosition(
        (position: any) => {
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
        },
        (error: any) => {
          reject(error);
        },
        {
          enableHighAccuracy: false,
          timeout: 6000,
          maximumAge: 60000,
        }
      );
    });
  };

  try {
    return await tryHighAccuracy();
  } catch {
    try {
      return await tryLowAccuracy();
    } catch {
      // 3. Fallback to IP Geolocation if device GPS is off or unavailable
      const ipCoords = await fetchIpLocation();
      return ipCoords;
    }
  }
};

export const getCurrentLocation = async (
  promptUser = false
): Promise<{ latitude: number; longitude: number }> => {
  const bestEffort = await getBestEffortLocation(promptUser);
  return bestEffort || DEFAULT_LOCATION;
};
