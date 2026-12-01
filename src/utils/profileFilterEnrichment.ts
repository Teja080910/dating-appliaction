import apiClient from '../api/apiClient';
import { normalizeProfile } from '../api/useProfile';
import { isSameUserId } from './sessionState';

/**
 * `/search` returns UserSearchResponse, which does not include englishLevel or
 * ethnicity. When those filters are active we fetch the full profile for the
 * candidates and merge the missing fields so the client-side filter can work.
 */
interface FilterMeta {
  englishLevel: string;
  ethnicity: string;
  language: string;
}

const EMPTY_META: FilterMeta = { englishLevel: '', ethnicity: '', language: '' };
const metaCache = new Map<string, FilterMeta>();
const inFlight = new Map<string, Promise<FilterMeta>>();

const resolveUid = (item: any): string =>
  String(item?.userId ?? item?.profile?.userId ?? item?.id ?? '').trim();

const fetchMeta = async (uid: string): Promise<FilterMeta> => {
  const cached = metaCache.get(uid);
  if (cached) return cached;

  const existing = inFlight.get(uid);
  if (existing) return existing;

  const request = (async () => {
    try {
      const res = await apiClient
        .get(`/profile/me/${uid}`)
        .catch(() => apiClient.post('/profile/me', null, { params: { userId: uid } }))
        .catch(() => apiClient.get('/profile/me', { params: { userId: uid } }))
        .catch(() => apiClient.get(`/profile/get/${uid}`));

      const profile = normalizeProfile(res?.data);
      const resolvedProfileId = String(profile?.userId ?? profile?.id ?? '').trim();
      // Guard against endpoints that silently return the authenticated user
      // instead of the requested candidate. Merging the wrong profile would
      // make ethnicity/englishLevel filters match against the wrong person.
      if (resolvedProfileId && !isSameUserId(resolvedProfileId, uid)) {
        return EMPTY_META;
      }

      const meta: FilterMeta = {
        englishLevel: String(profile?.englishLevel || '').trim(),
        ethnicity: String(profile?.ethnicity || '').trim(),
        language: String(profile?.language || '').trim(),
      };
      metaCache.set(uid, meta);
      return meta;
    } catch {
      // Do not cache failures: a transient network/auth error must not make
      // these profiles permanently invisible to the active filter.
      return EMPTY_META;
    } finally {
      inFlight.delete(uid);
    }
  })();

  inFlight.set(uid, request);
  return request;
};

const mapWithConcurrency = async <T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<void> => {
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index];
      index += 1;
      await worker(current);
    }
  });
  await Promise.all(runners);
};

export const enrichProfilesWithFilterFields = async (
  items: any[],
  need: { english?: boolean; ethnicity?: boolean; language?: boolean }
): Promise<any[]> => {
  if (!Array.isArray(items) || items.length === 0) return items;
  if (!need.english && !need.ethnicity && !need.language) return items;

  const indicesByUid = new Map<string, number[]>();

  items.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const profile = item?.profile || item;
    const missingEnglish =
      need.english && !String(profile?.englishLevel ?? item?.englishLevel ?? '').trim();
    const missingEthnicity =
      need.ethnicity &&
      !String(
        profile?.ethnicity ?? profile?.race ?? item?.ethnicity ?? item?.race ?? ''
      ).trim();
    const missingLanguage =
      need.language &&
      !String(profile?.language ?? item?.language ?? '').trim() &&
      !(Array.isArray(profile?.languages ?? item?.languages) &&
        (profile?.languages ?? item?.languages).length > 0);
    if (!missingEnglish && !missingEthnicity && !missingLanguage) return;

    const uid = resolveUid(item);
    if (!uid) return;

    const indices = indicesByUid.get(uid) || [];
    indices.push(index);
    indicesByUid.set(uid, indices);
  });

  if (indicesByUid.size === 0) return items;

  try {
    await mapWithConcurrency([...indicesByUid.keys()], 8, async (uid) => {
    const meta = await fetchMeta(uid);
    if (!meta.englishLevel && !meta.ethnicity && !meta.language) return;

    for (const index of indicesByUid.get(uid) || []) {
      const item = items[index];
      const mergedEnglish = item?.englishLevel || meta.englishLevel;
      const mergedEthnicity = item?.ethnicity || meta.ethnicity;
      const mergedLanguage = item?.language || meta.language;
      items[index] = {
        ...item,
        ...(mergedEnglish ? { englishLevel: mergedEnglish } : {}),
        ...(mergedEthnicity ? { ethnicity: mergedEthnicity } : {}),
        ...(mergedLanguage ? { language: mergedLanguage } : {}),
        ...(item?.profile && typeof item.profile === 'object'
          ? {
              profile: {
                ...item.profile,
                ...(mergedEnglish ? { englishLevel: item.profile.englishLevel || mergedEnglish } : {}),
                ...(mergedEthnicity ? { ethnicity: item.profile.ethnicity || mergedEthnicity } : {}),
                ...(mergedLanguage ? { language: item.profile.language || mergedLanguage } : {}),
              },
            }
          : {}),
      };
    }
    });
  } catch (e) {
    console.warn('[profileFilterEnrichment] enrichment failed:', e);
  }

  return items;
};

export const clearProfileFilterMetaCache = () => {
  metaCache.clear();
  inFlight.clear();
};
