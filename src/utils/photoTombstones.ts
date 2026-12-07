import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAbsoluteUrl } from '../api/apiClient';
import { isDeletedPhotoUri } from './imageHelpers';

/**
 * Every tombstone key that can belong to this user. The app has used several
 * userId formats (user code, digits only), so read/write all variants plus the
 * global key.
 */
export const getPhotoTombstoneKeys = (uid?: string | null): string[] => {
  const clean = String(uid ?? '').trim();
  const digits = clean.replace(/\D/g, '');
  const withoutUsrPrefix = clean.replace(/^usr[_-]/i, '');

  const keys = new Set<string>();
  if (clean) keys.add(`deleted_photos_${clean}`);
  if (withoutUsrPrefix && withoutUsrPrefix !== clean) {
    keys.add(`deleted_photos_${withoutUsrPrefix}`);
  }
  if (digits && digits !== clean) keys.add(`deleted_photos_${digits}`);
  keys.add('deleted_image_uris');
  return Array.from(keys);
};

/**
 * Reads the per-user and global photo deletion tombstones.
 *
 * Onboarding removals write to both keys when a userId is available and only
 * the global key otherwise, so both must be combined.
 */
export const readDeletedPhotoUris = async (
  uid?: string | null,
): Promise<string[]> => {
  const keys = getPhotoTombstoneKeys(uid);

  const combined = new Set<string>();
  for (const key of keys) {
    try {
      const raw = await AsyncStorage.getItem(key);
      const list = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list)) {
        list.forEach((item) => {
          if (typeof item === 'string' && item.trim()) {
            combined.add(item);
          }
        });
      }
    } catch {}
  }
  return Array.from(combined);
};

export const filterOutDeletedPhotoUris = (
  photos: (string | null | undefined)[],
  deletedUris: string[],
): string[] => {
  if (!Array.isArray(photos)) return [];
  return photos.filter(
    (photo): photo is string =>
      typeof photo === 'string' &&
      photo.trim().length > 0 &&
      !isDeletedPhotoUri(photo, deletedUris, getAbsoluteUrl),
  );
};

export const findDeletedGalleryImages = (
  gallery: any[],
  deletedUris: string[],
): any[] => {
  if (!Array.isArray(gallery) || deletedUris.length === 0) return [];
  return gallery.filter((image) => {
    const url =
      image?.imageUrl ?? image?.url ?? image?.image ?? image?.path ?? null;
    return typeof url === 'string' && isDeletedPhotoUri(url, deletedUris, getAbsoluteUrl);
  });
};
