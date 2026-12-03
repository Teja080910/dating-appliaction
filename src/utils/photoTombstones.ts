import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAbsoluteUrl } from '../api/apiClient';
import { isDeletedPhotoUri } from './imageHelpers';

/**
 * Reads the per-user and global photo deletion tombstones.
 *
 * Onboarding removals write to both keys when a userId is available and only
 * the global key otherwise, so both must be combined.
 */
export const readDeletedPhotoUris = async (
  uid?: string | null,
): Promise<string[]> => {
  const keys = [
    uid ? `deleted_photos_${String(uid)}` : null,
    'deleted_image_uris',
  ].filter(Boolean) as string[];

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
