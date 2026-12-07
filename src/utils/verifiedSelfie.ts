import AsyncStorage from '@react-native-async-storage/async-storage';

import { getAbsoluteUrl } from '../api/apiClient';
import { getFilenameFromUrl } from './imageHelpers';

export const VERIFIED_SELFIE_KEY = '@amara_verified_selfie_photo';

export const getVerifiedSelfieUri = async (): Promise<string> => {
  try {
    return String((await AsyncStorage.getItem(VERIFIED_SELFIE_KEY)) || '').trim();
  } catch {
    return '';
  }
};

/**
 * True when a gallery URI is the verified reference selfie. The marker may be a
 * local URI (new flow) or an uploaded URL (old flow), so compare absolute URLs
 * and non-generic filenames as well.
 */
export const isVerifiedSelfieUri = (
  uri: string | null | undefined,
  storedSelfie: string | null | undefined,
): boolean => {
  const clean = String(uri || '').trim();
  const selfie = String(storedSelfie || '').trim();
  if (!clean || !selfie) return false;

  const cleanAbs = getAbsoluteUrl(clean) || clean;
  const selfieAbs = getAbsoluteUrl(selfie) || selfie;
  if (clean === selfie || cleanAbs === selfieAbs) return true;

  const generic = ['photo.jpg', 'image.jpg', 'default.jpg'];
  const cleanFile = getFilenameFromUrl(clean).toLowerCase();
  const selfieFile = getFilenameFromUrl(selfie).toLowerCase();
  return Boolean(
    cleanFile &&
      selfieFile &&
      cleanFile === selfieFile &&
      !generic.includes(cleanFile) &&
      !generic.includes(selfieFile),
  );
};

export const filterVerifiedSelfie = <T extends string>(
  uris: T[],
  storedSelfie: string | null | undefined,
): T[] => uris.filter((uri) => !isVerifiedSelfieUri(uri, storedSelfie));
