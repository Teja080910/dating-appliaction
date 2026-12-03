import { Platform, PermissionsAndroid } from 'react-native';
import Geolocation from 'react-native-geolocation-service';
import {
  DEFAULT_LOCATION,
  getBestEffortLocation,
  getCurrentLocation,
} from '../src/utils/geolocation';

jest.mock('react-native-geolocation-service', () => ({
  __esModule: true,
  default: {
    getCurrentPosition: jest.fn(),
    requestAuthorization: jest.fn(),
  },
}));

const mockGeolocation = Geolocation as jest.Mocked<typeof Geolocation>;
const originalFetch = global.fetch;

const denyLocationPermission = () => {
  if (Platform.OS === 'ios') {
    (mockGeolocation.requestAuthorization as jest.Mock).mockResolvedValue('denied');
    return;
  }

  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
    [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]: PermissionsAndroid.RESULTS.DENIED,
    [PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]: PermissionsAndroid.RESULTS.DENIED,
  } as any);
};

describe('getCurrentLocation GPS fallback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('uses IP-based geolocation when GPS permission is denied', async () => {
    denyLocationPermission();

    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ latitude: 19.076, longitude: 72.8777 }),
    })) as any;

    await expect(getCurrentLocation(true)).resolves.toEqual({
      latitude: 19.076,
      longitude: 72.8777,
    });
    expect(mockGeolocation.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('falls back to the default location when IP geolocation is unavailable', async () => {
    denyLocationPermission();

    global.fetch = jest.fn(async () => {
      throw new Error('offline');
    }) as any;

    await expect(getCurrentLocation(true)).resolves.toEqual(DEFAULT_LOCATION);
    expect(mockGeolocation.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('returns null instead of the synthetic default for best-effort lookups', async () => {
    denyLocationPermission();

    global.fetch = jest.fn(async () => {
      throw new Error('offline');
    }) as any;

    await expect(getBestEffortLocation(true)).resolves.toBeNull();
    expect(mockGeolocation.getCurrentPosition).not.toHaveBeenCalled();
  });
});
