import { getCurrentLocation } from '../src/utils/geolocation';
import { reverseGeocodeCoordinates } from '../src/utils/reverseGeocode';
import {
  resolveProfileLocation,
  shouldAutoFetchLocationForGender,
} from '../src/utils/profileLocation';

jest.mock('../src/utils/geolocation', () => ({
  getCurrentLocation: jest.fn(),
}));

jest.mock('../src/utils/reverseGeocode', () => ({
  reverseGeocodeCoordinates: jest.fn(),
}));

const mockGetCurrentLocation = getCurrentLocation as jest.Mock;
const mockReverseGeocode = reverseGeocodeCoordinates as jest.Mock;

describe('female profile creation location', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('captures location only for female profiles', () => {
    expect(shouldAutoFetchLocationForGender('woman')).toBe(true);
    expect(shouldAutoFetchLocationForGender('female')).toBe(true);
    expect(shouldAutoFetchLocationForGender('straight_woman')).toBe(true);
    expect(shouldAutoFetchLocationForGender('Woman')).toBe(true);

    expect(shouldAutoFetchLocationForGender('man')).toBe(false);
    expect(shouldAutoFetchLocationForGender('straight_man')).toBe(false);
    expect(shouldAutoFetchLocationForGender('lgbtqia')).toBe(false);
    expect(shouldAutoFetchLocationForGender(null)).toBe(false);
    expect(shouldAutoFetchLocationForGender(undefined)).toBe(false);
  });

  it('resolves GPS coordinates into a full profile location', async () => {
    mockGetCurrentLocation.mockResolvedValue({ latitude: 19.076, longitude: 72.8777 });
    mockReverseGeocode.mockResolvedValue({
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
    });

    await expect(resolveProfileLocation()).resolves.toEqual({
      latitude: 19.076,
      longitude: 72.8777,
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
    });
    expect(mockGetCurrentLocation).toHaveBeenCalledWith(true);
    expect(mockReverseGeocode).toHaveBeenCalledWith(19.076, 72.8777);
  });

  it('returns null instead of blocking profile creation when location fails', async () => {
    mockGetCurrentLocation.mockRejectedValue(new Error('location unavailable'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(resolveProfileLocation()).resolves.toBeNull();
  });
});
