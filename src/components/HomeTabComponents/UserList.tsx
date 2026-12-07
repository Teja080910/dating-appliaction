import React, { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, DeviceEventEmitter, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useFocusEffect } from '@react-navigation/native';
import apiClient, { getAbsoluteUrl } from '../../api/apiClient';
import { useDiscovery } from '../../api/useDiscovery';
import AppContext from '../../context/CreateGlobalStateContext';
import UserCard from './UserCard';
import { getUserId } from '../../utils/sessionHelper';
import { isSameUserId } from '../../utils/session';
import { getSavedSearchFilters, getLocalBlockedUsers, getLocalDeletedAccounts, isAgeFilterExplicit } from '../../utils/types/AsyncStorage';
import { Colors, Spacing, useTheme } from '../../theme';
import { useResponsive } from '../../utils/responsive';
import { resolveProfileDistance, resolveProfileDistanceKm, filterByRadius } from '../../utils/distanceHelper';
import { enrichProfilesWithFilterFields } from '../../utils/profileFilterEnrichment';
import { normalizeEnglishLevel } from '../../utils/englishLevel';
import { normalizeEthnicity } from '../../utils/ethnicity';
import { normalizeAppearance } from '../../utils/appearance';
import { getAgeFromDob } from '../../utils/dateUtils';
import { t, useTranslation } from '../../i18n';


interface HomeUserListProps {
  filterByGender: string | null;
  mode?: 'online' | 'newest';
  filteredProfiles?: any[] | null;
  userLocation?: { latitude: number; longitude: number } | null;
}

const normalizeText = (value: unknown) => String(value || '').trim().toLowerCase();

const hasActiveSearchFilters = (saved: any): boolean => {
  if (!saved || typeof saved !== 'object') return false;
  if (saved.isFilterActive === false) return false;
  return Boolean(
    saved.showMe === 'straight_man' ||
    saved.showMe === 'both' ||
    (Array.isArray(saved.gender) && (saved.gender.includes(t('home.userlist.male')) || saved.gender.length > 1)) ||
    isAgeFilterExplicit(saved) ||
    (saved.minHeight !== undefined && (saved.minHeight > 120 || saved.maxHeight < 200)) ||
    (Array.isArray(saved.bodyType) && saved.bodyType.length > 0) ||
    (Array.isArray(saved.appearance) && saved.appearance.length > 0) ||
    (Array.isArray(saved.language) && saved.language.length > 0) ||
    (Array.isArray(saved.englishLevel) && saved.englishLevel.length > 0) ||
    (Array.isArray(saved.ethnicity) && saved.ethnicity.length > 0) ||
    (Array.isArray(saved.lookingFor) && saved.lookingFor.length > 0) ||
    (saved.smoke !== undefined && saved.smoke !== null && saved.smoke !== '') ||
    (saved.location &&
      saved.location.trim() !== '' &&
      saved.location !== t('search.location.my_current_location') &&
      saved.location !== 'Mumbai, India') ||
    saved.worldwide === true ||
    saved.nearMe === true ||
    saved.onlyOnline === true ||
    (saved.worldwide !== true && (
      (saved.maxDistanceKm !== undefined && saved.maxDistanceKm !== 50) ||
      (saved.searchRadius !== undefined && saved.searchRadius !== 50) ||
      (saved.radius !== undefined && saved.radius !== 50) ||
      Boolean(saved.hasExplicitDistance)
    ))
  );
};

export const matchesSearchFilters = (
  item: any,
  savedFilters: any
): boolean => {
  if (!item || !savedFilters || savedFilters.isFilterActive === false) return true;
  const p = item?.profile || item;

  // 1. Age — derive from DOB when possible; never assume a missing age is 24.
  const dobForAge = p.dob ?? item.dob ?? p.dateOfBirth ?? item.dateOfBirth;
  const dobAge = dobForAge ? getAgeFromDob(dobForAge) : null;
  const rawAge = p.age ?? item.age;
  const numericAge =
    rawAge !== undefined && rawAge !== null && String(rawAge).trim() !== ''
      ? Number(rawAge)
      : NaN;
  const pAge =
    dobAge !== null && dobAge > 0
      ? dobAge
      : Number.isFinite(numericAge) && numericAge > 0
      ? numericAge
      : null;

  // Age only applies when the user actually changed the range. The default
  // slider values must not narrow other filter results.
  if (isAgeFilterExplicit(savedFilters)) {
    const rawMinAge = savedFilters.minAge;
    const rawMaxAge = savedFilters.maxAge;
    const hasMinAge = rawMinAge !== undefined && rawMinAge !== null && rawMinAge !== '' && Number.isFinite(Number(rawMinAge));
    const hasMaxAge = rawMaxAge !== undefined && rawMaxAge !== null && rawMaxAge !== '' && Number.isFinite(Number(rawMaxAge));

    // If an age filter is active, profiles with no known age can't be verified
    // to match it, so exclude them rather than guessing an age.
    if ((hasMinAge || hasMaxAge) && pAge === null) return false;
    if (pAge !== null) {
      if (hasMinAge && pAge < Number(rawMinAge)) return false;
      if (hasMaxAge && pAge > Number(rawMaxAge)) return false;
    }
  }

  // 2. Height
  const pHeight = Number(p.height ?? item.height);
  const hasHeightFilter =
    (Number.isFinite(Number(savedFilters.minHeight)) && Number(savedFilters.minHeight) > 120) ||
    (Number.isFinite(Number(savedFilters.maxHeight)) && Number(savedFilters.maxHeight) < 200);
  if (Number.isFinite(pHeight) && pHeight > 0) {
    if (Number.isFinite(Number(savedFilters.minHeight)) && pHeight < Number(savedFilters.minHeight)) return false;
    if (Number.isFinite(Number(savedFilters.maxHeight)) && pHeight > Number(savedFilters.maxHeight)) return false;
  } else if (hasHeightFilter) {
    return false;
  }

  // 3. Body Type
  if (Array.isArray(savedFilters.bodyType) && savedFilters.bodyType.length > 0) {
    const rawBt = String(p.bodyType ?? item.bodyType ?? '').toLowerCase().trim();
    if (!rawBt) return false;
    const match = savedFilters.bodyType.some((bt: string) => {
      const target = String(bt).toLowerCase().trim();
      return rawBt.includes(target) || target.includes(rawBt);
    });
    if (!match) return false;
  }

  // 4. Appearance
  if (Array.isArray(savedFilters.appearance) && savedFilters.appearance.length > 0) {
    const rawAppText = String(p.appearance ?? item.appearance ?? '').toLowerCase().trim();
    if (!rawAppText) return false;
    const rawApp = normalizeAppearance(rawAppText);
    const match = savedFilters.appearance.some((app: string) => {
      const targetNorm = normalizeAppearance(app);
      if (rawApp && targetNorm) return rawApp === targetNorm;
      return rawAppText === String(app).toLowerCase().trim();
    });
    if (!match) return false;
  }

  // 5. Language
  if (Array.isArray(savedFilters.language) && savedFilters.language.length > 0) {
    const pLang = String(p.language ?? item.language ?? '').toLowerCase();
    const pLangs = Array.isArray(p.languages ?? item.languages)
      ? (p.languages ?? item.languages).map((l: any) => String(l).toLowerCase())
      : [];
    if (!pLang && pLangs.length === 0) return false;
    const match = savedFilters.language.some((lang: string) => {
      const target = String(lang).toLowerCase().trim();
      return pLang.includes(target) || pLangs.some((l: string) => l.includes(target));
    });
    if (!match) return false;
  }

  // 6. English Level
  if (Array.isArray(savedFilters.englishLevel) && savedFilters.englishLevel.length > 0) {
    const rawLvlText = String(p.englishLevel ?? item.englishLevel ?? '').toLowerCase().trim();
    if (!rawLvlText) return false;
    const rawLvl = normalizeEnglishLevel(rawLvlText);
    const match = savedFilters.englishLevel.some((lvl: string) => {
      const targetNorm = normalizeEnglishLevel(lvl);
      if (rawLvl && targetNorm) return targetNorm === rawLvl;
      return rawLvlText === String(lvl).toLowerCase().trim();
    });
    if (!match) return false;
  }

  // 7. Ethnicity
  if (Array.isArray(savedFilters.ethnicity) && savedFilters.ethnicity.length > 0) {
    const rawEth = normalizeEthnicity(
      p.ethnicity ?? item.ethnicity ?? p.race ?? item.race ?? ''
    ).toLowerCase().trim();
    // /search often omits ethnicity. Do not drop candidates just because the
    // field is missing; the backend may already have applied the filter.
    if (rawEth) {
      const match = savedFilters.ethnicity.some((eth: string) => {
        const target = normalizeEthnicity(eth).toLowerCase().trim();
        return rawEth.includes(target) || target.includes(rawEth);
      });
      if (!match) return false;
    }
  }

  // 8. Looking For
  if (Array.isArray(savedFilters.lookingFor) && savedFilters.lookingFor.length > 0) {
    const rawLf = String(p.lookingFor ?? item.lookingFor ?? '').toLowerCase().trim();
    if (!rawLf) return false;
    const match = savedFilters.lookingFor.some((lf: string) => {
      const target = String(lf).toLowerCase().trim();
      return rawLf.includes(target) || target.includes(rawLf);
    });
    if (!match) return false;
  }

  // 9. Smoke
  if (savedFilters.smoke !== undefined && savedFilters.smoke !== null && savedFilters.smoke !== '') {
    const rawSmoke = String(p.smoke ?? item.smoke ?? '').toLowerCase().trim();
    const filterSmoke = String(savedFilters.smoke).toLowerCase().trim();
    if (!rawSmoke) return false;
    if (filterSmoke === 'no') {
      if (!['no', 'false', '0', 'never', 'non-smoker', 'non smoker'].includes(rawSmoke)) return false;
    } else if (filterSmoke === 'yes') {
      if (!['yes', 'true', '1', 'smoker'].includes(rawSmoke)) return false;
    } else if (filterSmoke === 'sometimes') {
      if (!['sometimes', 'occasionally'].includes(rawSmoke)) return false;
    }
  }

  // 10. Online only
  if (savedFilters.onlyOnline) {
    const isOnline = Boolean(p.online ?? item.online);
    if (!isOnline) return false;
  }

  return true;
};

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
  return Math.round(R * c);
};



const extractFirstImagePath = (value: unknown): string | null => {
  if (typeof value === 'string') return value.trim() || null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const candidate = extractFirstImagePath(item);
      if (candidate) return candidate;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return (
      extractFirstImagePath(obj.imageUrl) ||
      extractFirstImagePath(obj.profileImageUrl) ||
      extractFirstImagePath(obj.url) ||
      extractFirstImagePath(obj.uri) ||
      extractFirstImagePath(obj.path) ||
      null
    );
  }
  return null;
};

const resolveHomeCardImage = (item: any) => {
  const profile = item?.profile || item;
  const imagePath =
    [
      profile?.profileImageUrl, item?.profileImageUrl,
      profile?.imageUrl, item?.imageUrl,
      profile?.images, item?.images,
      profile?.photos, item?.photos,
      profile?.photo, item?.photo,
    ]
      .map(extractFirstImagePath)
      .find(Boolean) || null;
  return imagePath ? getAbsoluteUrl(imagePath) : null;
};

const resolveProfileUserId = (item: any): string | number | null => {
  const ids = [
    item?.userId, item?.profile?.userId,
    item?.user?.userId, item?.profile?.user?.userId,
    item?.id, item?.user?.id, item?.profile?.user?.id,
    item?.ID, item?.user?.ID,
    item?.email, item?.user?.email, item?.profile?.email,
    item?.name,
  ];
  for (const id of ids) {
    if (id === null || id === undefined) continue;
    const normalized = String(id).trim();
    if (!normalized || normalized === '0' || normalized === 'null' || normalized === 'undefined') continue;
    if (/^[A-Za-z0-9_-]+$/.test(normalized) && /[A-Za-z]/.test(normalized)) return normalized;
    const num = Number(id);
    if (Number.isFinite(num) && num > 0) return num;
    return normalized;
  }
  return null;
};

const parseUserCollection = (data: any) =>
  (Array.isArray(data?.content) ? data.content : null) ||
  (Array.isArray(data?.data) ? data.data : null) ||
  (Array.isArray(data?.users) ? data.users : null) ||
  (Array.isArray(data?.profiles) ? data.profiles : null) ||
  (Array.isArray(data) ? data : []);

export const isFemaleGenderValue = (val: string) => {
  const s = String(val || '').toLowerCase().trim();
  return (
    s === 'f' ||
    s === 'female' ||
    s === 'woman' ||
    s === 'straight_woman' ||
    s.startsWith('f') ||
    s.includes('female') ||
    s.includes('woman')
  );
};

export const isMaleGenderValue = (val: string) => {
  const s = String(val || '').toLowerCase().trim();
  return (
    s === 'm' ||
    s === 'male' ||
    s === 'man' ||
    s === 'straight_man' ||
    (s.startsWith('m') && !s.includes('female')) ||
    (s.includes('male') && !s.includes('female')) ||
    (s.includes('man') && !s.includes('woman'))
  );
};

const matchesGenderSelection = (
  item: any,
  selectedGender: string | null,
  activeGenders?: string[] | null
) => {
  const rawGender =
    item?.profile?.gender ||
    item?.gender ||
    item?.user?.gender ||
    item?.genderOrientation?.gender ||
    item?.profile?.genderOrientation?.gender ||
    item?.sex ||
    item?.userGender ||
    '';
  const gender = normalizeText(rawGender);

  // If gender is completely empty/unspecified on a real DB account, keep it
  if (!gender) return true;

  const isMan = isMaleGenderValue(gender);
  const isWoman = isFemaleGenderValue(gender);

  if (activeGenders && activeGenders.length > 0) {
    const wantsMen = activeGenders.some((g) => isMaleGenderValue(g) || String(g).toLowerCase() === 'both');
    const wantsWomen = activeGenders.some((g) => isFemaleGenderValue(g) || String(g).toLowerCase() === 'both');
    if (wantsMen && wantsWomen) return isMan || isWoman;
    if (wantsMen) return isMan;
    if (wantsWomen) return isWoman;
  }

  if (selectedGender === 'both') return isMan || isWoman;
  if (selectedGender === 'straight_man') return isMan;
  return isWoman;
};

const keepInvitableProfiles = (items: any[]) =>
  items.filter((item) => {
    const uid = resolveProfileUserId(item);
    if (!uid) return false;
    const rawAge = item?.age ?? item?.profile?.age ?? item?.user?.age;
    const dob = item?.dob ?? item?.profile?.dob ?? item?.user?.dob;
    if (dob) {
      const dobAge = getAgeFromDob(dob);
      if (dobAge !== null && dobAge < 18) return false;
    }
    if (rawAge !== undefined && rawAge !== null && Number(rawAge) < 18) {
      return false;
    }
    return true;
  });

export const isDeletedProfile = (item: any, deletedIds: string[] = []): boolean => {
  if (!item) return true;
  const p = item?.profile || {};
  const u = item?.user || {};

  if (item.isDeleted === true || p.isDeleted === true || u.isDeleted === true) return true;
  if (item.deleted === true || p.deleted === true || u.deleted === true) return true;
  if (item.deactivated === true || p.deactivated === true || u.deactivated === true) return true;
  if (item.isActive === false || p.isActive === false || u.isActive === false) return true;

  const status = String(item.status || p.status || u.status || '').toUpperCase();
  if (['DELETED', 'DEACTIVATED', 'INACTIVE', 'SUSPENDED', 'SCHEDULED_FOR_DELETION', 'PENDING_DELETION'].includes(status)) {
    return true;
  }

  const accountStatus = String(item.accountStatus || p.accountStatus || u.accountStatus || '').toUpperCase();
  if (['DELETED', 'DEACTIVATED', 'INACTIVE', 'SUSPENDED', 'SCHEDULED_FOR_DELETION', 'PENDING_DELETION'].includes(accountStatus)) {
    return true;
  }

  if (deletedIds && deletedIds.length > 0) {
    const uid = String(resolveProfileUserId(item) || '').trim();
    const itemId = String(item?.id || '').trim();
    const itemUserId = String(item?.userId || p?.userId || u?.userId || '').trim();
    if (
      (Boolean(uid) && deletedIds.includes(uid)) ||
      (Boolean(itemId) && deletedIds.includes(itemId)) ||
      (Boolean(itemUserId) && deletedIds.includes(itemUserId))
    ) {
      return true;
    }
  }

  return false;
};

const isBlockedProfile = (item: any, blockedIds: string[]): boolean => {
  if (!blockedIds || blockedIds.length === 0) return false;
  const uid = String(resolveProfileUserId(item) || '').trim();
  const itemId = String(item?.id || '').trim();
  const itemUserId = String(item?.userId || item?.profile?.userId || '').trim();
  return (
    (Boolean(uid) && blockedIds.includes(uid)) ||
    (Boolean(itemId) && blockedIds.includes(itemId)) ||
    (Boolean(itemUserId) && blockedIds.includes(itemUserId))
  );
};

const dedupeProfiles = (list: any[]): any[] => {
  const seen = new Set<string>();
  return list.filter((item) => {
    const id = String(resolveProfileUserId(item) || item?.id || item?.userId || '').trim();
    if (!id) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
};

const INACTIVE_LOCATION_LABELS = new Set([
  '',
  'my current location',
  'search near me',
  'current location',
  'mumbai, india',
]);

const isCustomLocationLabel = (value?: string | null): boolean => {
  const normalized = String(value || '').trim().toLowerCase();
  return Boolean(normalized) && !INACTIVE_LOCATION_LABELS.has(normalized);
};

const getSavedFilterCoords = (
  savedFilters: any
): { latitude: number; longitude: number } | null => {
  const latitude = Number(savedFilters?.latitude);
  const longitude = Number(savedFilters?.longitude);
  if (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude !== 0 &&
    longitude !== 0
  ) {
    return { latitude, longitude };
  }
  return null;
};

/**
 * Filters profiles by the selected search radius.
 *
 * For "Search near me" we anchor the search to the device/custom GPS
 * coordinates (never to the nearest-city label) and require a real distance so
 * unrelated profiles do not leak into the nearby feed.
 */
const applyRadiusFilter = (
  items: any[],
  savedFilters: any,
  deviceUserLocation: { latitude: number; longitude: number } | null,
  customLocationCoords: { latitude: number; longitude: number } | null,
  location: string
): { items: any[]; nearMeActive: boolean } => {
  const nearMeActive = savedFilters?.nearMe === true && savedFilters?.worldwide !== true;
  const effectiveUserLocation = customLocationCoords ?? deviceUserLocation;
  const hasActiveLocation = Boolean(
    savedFilters?.location &&
      savedFilters.location !== 'My current location' &&
      savedFilters.location !== 'Search near me' &&
      savedFilters.location !== 'Mumbai, India'
  );
  const shouldApplyRadiusFilter = Boolean(
    savedFilters &&
      savedFilters.isFilterActive !== false &&
      !savedFilters.worldwide &&
      (nearMeActive ||
        hasActiveLocation ||
        (savedFilters.maxDistanceKm !== undefined && savedFilters.maxDistanceKm !== 50) ||
        (savedFilters.searchRadius !== undefined && savedFilters.searchRadius !== 50) ||
        (savedFilters.radius !== undefined && savedFilters.radius !== 50) ||
        Boolean(savedFilters.hasExplicitDistance))
  );

  if (!shouldApplyRadiusFilter) {
    return { items, nearMeActive };
  }

  // Near-me prefers the freshly resolved device position. A custom location
  // keeps using its pinned coordinates.
  const anchor = nearMeActive
    ? deviceUserLocation ?? customLocationCoords ?? getSavedFilterCoords(savedFilters)
    : effectiveUserLocation;

  // Without coordinates there is nothing reliable to measure against, so keep
  // the candidates rather than showing an empty feed.
  if (nearMeActive && !anchor) {
    return { items, nearMeActive };
  }

  const filtered = filterByRadius(
    items,
    savedFilters,
    anchor,
    nearMeActive ? null : location,
    {
      strict: nearMeActive,
      preferLocalAnchor: Boolean(effectiveUserLocation) || isCustomLocationLabel(location),
    }
  );

  if (!nearMeActive) {
    return { items: filtered, nearMeActive };
  }

  const sorted = [...filtered].sort((a, b) => {
    const aDistance = resolveProfileDistanceKm(a, anchor, null, {
      strict: true,
      preferLocalAnchor: true,
    });
    const bDistance = resolveProfileDistanceKm(b, anchor, null, {
      strict: true,
      preferLocalAnchor: true,
    });
    return (aDistance ?? Infinity) - (bDistance ?? Infinity);
  });

  return { items: sorted, nearMeActive };
};

const UserList = ({
  filterByGender,
  mode = 'online',
  filteredProfiles = null,
  userLocation = null,
}: HomeUserListProps) => {
  useTranslation();
  const insets = useSafeAreaInsets();
  const { filterUsers, searchUsers } = useDiscovery();
  const { width, columns, getCardWidth } = useResponsive();
  const {
    showMe,
    authUserId,
    resetSearchFilters,
    setFilteredProfiles,
    location,
    locationCoords,
    distanceRange,
    isChecked,
  } = useContext(AppContext);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nearMeActive, setNearMeActive] = useState(false);
  const [resolvedBackendUserId, setResolvedBackendUserId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshedUserLocation, setRefreshedUserLocation] = useState<
    { latitude: number; longitude: number } | null
  >(null);
  const [cachedPhysicalLocation, setCachedPhysicalLocation] = useState<
    { latitude: number; longitude: number } | null
  >(null);

  useEffect(() => {
    let isMounted = true;
    const loadCachedLocation = async () => {
      try {
        const [latRaw, lngRaw, jsonRaw] = await Promise.all([
          AsyncStorage.getItem('userLat'),
          AsyncStorage.getItem('userLng'),
          AsyncStorage.getItem('@amara_last_physical_coords'),
        ]);
        let latitude = Number(latRaw);
        let longitude = Number(lngRaw);
        if ((!Number.isFinite(latitude) || !Number.isFinite(longitude)) && jsonRaw) {
          const parsed = JSON.parse(jsonRaw);
          latitude = Number(parsed?.latitude);
          longitude = Number(parsed?.longitude);
        }
        if (
          isMounted &&
          Number.isFinite(latitude) &&
          Number.isFinite(longitude) &&
          (latitude !== 0 || longitude !== 0)
        ) {
          setCachedPhysicalLocation({ latitude, longitude });
        }
      } catch {}
    };
    void loadCachedLocation();
    return () => {
      isMounted = false;
    };
  }, []);

  const refreshPhysicalLocation = React.useCallback(async () => {
    try {
      // Lazy-load the native geolocation module so pure filter utilities can be
      // imported in tests without pulling in the native module.
      const { getBestEffortLocation } = require('../../utils/geolocation');
      const location = await getBestEffortLocation(false).catch(() => null);
      if (location) {
        setRefreshedUserLocation(location);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (userLocation) {
      // A fresh value from HomeScreen wins over the reset-time refresh.
      setRefreshedUserLocation(null);
      return;
    }
    void refreshPhysicalLocation();
  }, [userLocation, refreshPhysicalLocation]);

  // A chosen custom city must override the device GPS for radius filtering.
  const effectiveUserLocation = locationCoords ?? userLocation;
  // The distance badge always reflects the user's real physical position.
  // A custom location only controls which area is searched; it must not make a
  // profile look nearby when the user is physically far away.
  const physicalUserLocation =
    refreshedUserLocation ?? userLocation ?? cachedPhysicalLocation ?? null;
  const displayDistanceAnchor =
    physicalUserLocation ?? (nearMeActive ? effectiveUserLocation : null);
  const displayDistanceCity = null;
  const preferLocalDistance = Boolean(displayDistanceAnchor);
  const hasCustomSearchLocation = isCustomLocationLabel(location);
  const ignoreBackendDistance =
    !displayDistanceAnchor && hasCustomSearchLocation;

  const handleResetFilters = async () => {
    try {
      setLoading(true);
      await resetSearchFilters();
      setFilteredProfiles(null);
      setRefreshKey((prev) => prev + 1);
      // Re-resolve the physical position right away; the custom location was
      // cleared, so the distance badges must not keep using stale coordinates.
      void refreshPhysicalLocation();
    } catch (e) {
      console.error('Failed to reset search filters:', e);
    }
  };

  const handleRefresh = () => {
    setLoading(true);
    setRefreshKey((prev) => prev + 1);
  };

  useFocusEffect(
    React.useCallback(() => {
      setRefreshKey((prev) => prev + 1);
    }, [])
  );

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('AMARA_PROFILE_UPDATED', (data: any) => {
      if (data?.uid) {
        setProfiles((prevProfiles) =>
          prevProfiles.map((user) => {
            const uId = String(resolveProfileUserId(user) || user?.id || '');
            if (isSameUserId(uId, data.uid)) {
              return {
                ...user,
                ...(data.name || data.displayName ? { name: data.displayName || data.name, displayName: data.displayName || data.name } : {}),
                ...(data.bio !== undefined ? { bio: data.bio } : {}),
                ...(data.photos ? { photos: data.photos, images: data.photos } : {}),
                ...(data.photo ? { photo: data.photo, profileImageUrl: data.photo } : {}),
              };
            }
            return user;
          })
        );
      }
      setRefreshKey((prev) => prev + 1);
    });
    return () => {
      sub.remove();
    };
  }, []);

  const filterUsersMutationRef = useRef(filterUsers.mutateAsync);
  const searchUsersMutationRef = useRef(searchUsers.mutateAsync);

  useEffect(() => {
    filterUsersMutationRef.current = filterUsers.mutateAsync;
    searchUsersMutationRef.current = searchUsers.mutateAsync;
  }, [filterUsers.mutateAsync, searchUsers.mutateAsync]);

  useEffect(() => {
    let isMounted = true;
    getUserId().then((id) => { if (isMounted) setResolvedBackendUserId(id); });
    return () => { isMounted = false; };
  }, [authUserId]);

  useEffect(() => {
    let isMounted = true;
    const fetchMatches = async () => {
      try {
        setLoading(true);
        setLoadingMore(false);
        // Men browsing always target women ('straight_woman') per PRD FR-12 / BR-04
        const selectedGender = filterByGender || 'straight_woman';
        let items: any[] = [];
        let loadedPage = 0;
        let rawHasMore = true;

        const resolvedUserId = resolvedBackendUserId || (await getUserId());
        const savedFilters = await getSavedSearchFilters(resolvedUserId);
        const hasFilters = hasActiveSearchFilters(savedFilters);

        try {
          if (filteredProfiles !== null) {
            items = filteredProfiles;
          } else if (hasFilters) {
            // Apply saved filters across tabs:
            const searchPayload: Record<string, any> = {
              ...savedFilters,
              userId: resolvedUserId || undefined,
              gender: savedFilters?.gender || (selectedGender === 'straight_man' ? ['Male'] : ['Female']),
              onlyOnline: mode === 'online' ? (savedFilters?.onlyOnline === true) : undefined,
              sortBy: mode === 'online' ? 'active' : 'createdAt',
              maxDistanceKm: (savedFilters?.maxDistanceKm ?? savedFilters?.searchRadius ?? savedFilters?.radius),
              searchRadius: (savedFilters?.maxDistanceKm ?? savedFilters?.searchRadius ?? savedFilters?.radius),
              radius: (savedFilters?.maxDistanceKm ?? savedFilters?.searchRadius ?? savedFilters?.radius),
              latitude: userLocation?.latitude,
              longitude: userLocation?.longitude,
              page: 0,
              size: 100,
            };
            // Pull several pages up front so local filtering has a useful
            // candidate pool. Fetch them in parallel: the previous sequential
            // loop made Discover wait for 5 round trips before rendering.
            const FILTER_PAGE_SIZE = 100;
            const FILTER_INITIAL_PAGES = 5;
            const merged: any[] = [];
            const seenIds = new Set<string>();
            let more = false;

            const pageResults = await Promise.all(
              Array.from({ length: FILTER_INITIAL_PAGES }, (_, fetchPage) =>
                filterUsersMutationRef
                  .current({
                    ...searchPayload,
                    page: fetchPage,
                    size: FILTER_PAGE_SIZE,
                  })
                  .catch((searchErr) => {
                    console.warn('[UserList] /search page failed:', searchErr);
                    return null;
                  })
              )
            );

            pageResults.forEach((searchRes) => {
              if (!searchRes) return;
              const pageItems = parseUserCollection(searchRes);
              for (const pageItem of pageItems) {
                const id = String(resolveProfileUserId(pageItem) || pageItem?.id || '');
                if (id && seenIds.has(id)) continue;
                if (id) seenIds.add(id);
                merged.push(pageItem);
              }
              if (pageItems.length >= FILTER_PAGE_SIZE) more = true;
            });

            items = merged;
            rawHasMore = more;
            loadedPage = FILTER_INITIAL_PAGES - 1;

            // Safety net: if the backend search returns nothing (bad filter
            // mapping / location issue), fall back to the dashboard list and
            // let the client-side filters decide.
            if (items.length === 0) {
              try {
                const fallbackRes = await apiClient.get(
                  mode === 'online' ? '/dashboard/online' : '/dashboard/recent',
                  { params: { page: 0, size: 100, userId: resolvedUserId || undefined } }
                );
                items = parseUserCollection(fallbackRes.data);
                loadedPage = 0;
                rawHasMore = false;
              } catch {}
            }
          } else if (mode === 'online') {
            // Fetch both feeds in parallel instead of waiting for one and then
            // the other.
            const [onlineRes, recentRes] = await Promise.all([
              apiClient
                .get('/dashboard/online', {
                  params: {
                    page: 0,
                    size: 50,
                    userId: resolvedUserId || undefined,
                    gender: selectedGender === 'straight_man' ? 'man' : 'woman',
                  },
                })
                .catch((onlineError) => {
                  console.log('[UserList] /dashboard/online failed, trying fallback');
                  return null;
                }),
              apiClient
                .get('/dashboard/recent', {
                  params: {
                    page: 0,
                    size: 50,
                    userId: resolvedUserId || undefined,
                    gender: selectedGender === 'straight_man' ? 'man' : 'woman',
                  },
                })
                .catch((recentErr) => {
                  console.log('[UserList] /dashboard/recent failed:', recentErr);
                  return null;
                }),
            ]);

            items = parseUserCollection(onlineRes?.data);
            const recentItems = parseUserCollection(recentRes?.data);
            if (recentItems.length > 0) {
              const existingIds = new Set(
                items.map((i: any) => String(resolveProfileUserId(i) || i?.id || ''))
              );
              for (const rItem of recentItems) {
                const rId = String(resolveProfileUserId(rItem) || rItem?.id || '');
                if (rId && !existingIds.has(rId)) {
                  existingIds.add(rId);
                  items.push(rItem);
                }
              }
            }

            if (!items || items.length === 0) {
              try {
                const searchRes = await searchUsersMutationRef.current({
                  sortBy: 'recent',
                  gender: selectedGender === 'straight_man' ? 'man' : 'woman',
                });
                items = parseUserCollection(searchRes);
              } catch {}
            }
          } else {
            // Newest Tab: Fetch recent profiles and newly created database
            // users in parallel.
            const [recentRes, searchRes] = await Promise.all([
              apiClient
                .get('/dashboard/recent', {
                  params: {
                    page: 0,
                    size: 50,
                    userId: resolvedUserId || undefined,
                    gender: selectedGender === 'straight_man' ? 'man' : 'woman',
                  },
                })
                .catch((recentError) => {
                  console.log('[UserList] /dashboard/recent error:', recentError);
                  return null;
                }),
              searchUsersMutationRef
                .current({
                  sortBy: 'createdAt',
                  gender: selectedGender === 'straight_man' ? 'man' : 'woman',
                })
                .catch((searchError) => {
                  console.log('[UserList] searchUsers fallback error:', searchError);
                  return null;
                }),
            ]);

            items = parseUserCollection(recentRes?.data);
            const searchItems = parseUserCollection(searchRes);
            if (searchItems.length > 0) {
              const existingIds = new Set(
                items.map((i: any) => String(resolveProfileUserId(i) || i?.id || ''))
              );
              const newItemsToAdd: any[] = [];
              for (const sItem of searchItems) {
                const sId = String(resolveProfileUserId(sItem) || sItem?.id || '');
                if (sId && !existingIds.has(sId)) {
                  existingIds.add(sId);
                  newItemsToAdd.push(sItem);
                }
              }
              items = [...newItemsToAdd, ...items];
            }

            // Fallback: If still empty, try /dashboard/recent without gender filter in case backend filters differently
            if (!items || items.length === 0) {
              try {
                const rawRecent = await apiClient.get('/dashboard/recent', {
                  params: { page: 0, size: 20, userId: resolvedUserId || undefined },
                });
                const rawItems = parseUserCollection(rawRecent.data);
                if (rawItems && rawItems.length > 0) {
                  items = rawItems;
                }
              } catch {}
            }
          }
        } catch (err) {
          console.warn('[UserList] Discovery API failed (no mock fallback):', err);
          items = [];
        }

        if (!hasFilters) {
          loadedPage = 0;
          rawHasMore = items.length >= 50;
        }

        // Discover only shows real database profiles. If the API returns nothing
        // (or fails), the list stays empty so errors are visible instead of
        // being replaced by demo/mock profiles.
        if (!items) {
          items = [];
        }

        // Merge any locally registered profiles on this device so newly created accounts appear immediately
        const [blockedUserIds, deletedAccountIds] = await Promise.all([
          getLocalBlockedUsers(resolvedUserId),
          getLocalDeletedAccounts(),
        ]);

        try {
          const rawReg = await AsyncStorage.getItem('@amara_registered_profiles');
          if (rawReg) {
            const regList = JSON.parse(rawReg);
            if (Array.isArray(regList) && regList.length > 0) {
              const existingIds = new Set(
                items.map((i: any) => String(resolveProfileUserId(i) || i?.id || ''))
              );
              const newlyCreated: any[] = [];
              for (const rItem of regList) {
                const rId = String(resolveProfileUserId(rItem) || rItem?.id || '');
                if (rId && !existingIds.has(rId) && !isDeletedProfile(rItem, deletedAccountIds)) {
                  existingIds.add(rId);
                  newlyCreated.push({
                    ...rItem,
                    online: true,
                  });
                }
              }
              // Prepend newly created profiles at the very top of Discover!
              if (newlyCreated.length > 0) {
                items = [...newlyCreated, ...items];
              }
            }
          }
        } catch {}

        // /search does not reliably return englishLevel/ethnicity/language.
        // Fetch those fields for candidates only when the corresponding
        // filters are active.
        const needsEnglishLevel =
          Array.isArray(savedFilters?.englishLevel) && savedFilters.englishLevel.length > 0;
        const serverSideEthnicity =
          Array.isArray(savedFilters?.ethnicity) && savedFilters.ethnicity.length === 1;
        const needsEthnicity =
          !serverSideEthnicity &&
          Array.isArray(savedFilters?.ethnicity) &&
          savedFilters.ethnicity.length > 0;
        const needsLanguage =
          Array.isArray(savedFilters?.language) && savedFilters.language.length > 0;
        const localSavedFilters = serverSideEthnicity && savedFilters
          ? { ...savedFilters, ethnicity: [] }
          : savedFilters;
        let filterReadyItems = items;
        if (needsEnglishLevel || needsEthnicity || needsLanguage) {
          // Apply every other filter first so we only fetch full profiles for
          // candidates that can actually match.
          const preFiltered =
            hasFilters && savedFilters
              ? items.filter((item) =>
                  matchesSearchFilters(item, {
                    ...savedFilters,
                    englishLevel: [],
                    ethnicity: [],
                    language: [],
                  })
                )
              : items;

          filterReadyItems = await enrichProfilesWithFilterFields(preFiltered, {
            english: needsEnglishLevel,
            ethnicity: needsEthnicity,
            language: needsLanguage,
          });
        }

        const activeGenders =
          savedFilters?.gender ||
          (savedFilters?.showMe ? [savedFilters.showMe] : (showMe ? [showMe] : null));
        const filteredByAttributes = hasFilters && localSavedFilters
          ? filterReadyItems.filter((item) => matchesSearchFilters(item, localSavedFilters))
          : filterReadyItems;
        const activeItems = filteredByAttributes.filter((item) => !isDeletedProfile(item, deletedAccountIds));
        const unblockedItems = activeItems.filter((item) => !isBlockedProfile(item, blockedUserIds));
        const genderMatched = unblockedItems.filter((item) =>
          matchesGenderSelection(item, selectedGender, activeGenders) &&
          (mode === 'online' && savedFilters?.onlyOnline ? (item?.online === true || item?.profile?.online === true) : true)
        );
        const invitable = keepInvitableProfiles(genderMatched);
        const radiusResult = applyRadiusFilter(
          invitable,
          savedFilters,
          userLocation,
          locationCoords,
          location
        );
        const finalItems = resolvedBackendUserId
          ? radiusResult.items.filter((item) => {
              const itemUserId = String(resolveProfileUserId(item) || '');
              return itemUserId && itemUserId !== String(resolvedBackendUserId);
            })
          : radiusResult.items;

        if (isMounted) {
          setNearMeActive(radiusResult.nearMeActive);
          setProfiles(dedupeProfiles(finalItems));
          setPage(loadedPage);
          setHasMore(rawHasMore);
          setLoadingMore(false);
        }
      } catch (error) {
        console.warn('Home load failed:', error);
        if (isMounted) {
          setProfiles([]);
          setHasMore(false);
          setLoadingMore(false);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    };

    fetchMatches();
    return () => { isMounted = false; };
  }, [mode, filterByGender, showMe, resolvedBackendUserId, filteredProfiles, refreshKey, distanceRange, isChecked, userLocation, locationCoords, effectiveUserLocation, location]);

  const handleLoadMore = async () => {
    if (loading || loadingMore || !hasMore) return;
    try {
      setLoadingMore(true);
      const nextPage = page + 1;
      const selectedGender = filterByGender || 'straight_woman';
      const resolvedUserId = resolvedBackendUserId || (await getUserId());
      const savedFilters = await getSavedSearchFilters(resolvedUserId);
      const hasFilters = hasActiveSearchFilters(savedFilters);

      const pageSize = hasFilters ? 100 : 50;
      const genderParam = selectedGender === 'straight_man' ? 'man' : 'woman';
      let newItems: any[] = [];
      let rawHasMore = false;

      const mergeUnique = (base: any[], extra: any[]) => {
        const seen = new Set(base.map((i) => String(resolveProfileUserId(i) || i?.id || '')));
        const merged = [...base];
        for (const item of extra) {
          const id = String(resolveProfileUserId(item) || item?.id || '');
          if (id && seen.has(id)) continue;
          if (id) seen.add(id);
          merged.push(item);
        }
        return merged;
      };

      if (hasFilters) {
        const searchPayload: Record<string, any> = {
          ...savedFilters,
          userId: resolvedUserId || undefined,
          gender: savedFilters?.gender || (selectedGender === 'straight_man' ? ['Male'] : ['Female']),
          onlyOnline: mode === 'online' ? (savedFilters?.onlyOnline === true) : undefined,
          sortBy: mode === 'online' ? 'active' : 'createdAt',
          page: nextPage,
          size: pageSize,
        };
        const searchRes = await filterUsersMutationRef.current(searchPayload);
        newItems = parseUserCollection(searchRes);
        rawHasMore = newItems.length >= pageSize;
      } else if (mode === 'online') {
        const [onlineRes, recentRes] = await Promise.all([
          apiClient.get('/dashboard/online', {
            params: { page: nextPage, size: pageSize, userId: resolvedUserId || undefined, gender: genderParam },
          }).catch(() => null),
          apiClient.get('/dashboard/recent', {
            params: { page: nextPage, size: pageSize, userId: resolvedUserId || undefined, gender: genderParam },
          }).catch(() => null),
        ]);
        const onlineItems = parseUserCollection(onlineRes?.data);
        const recentItems = parseUserCollection(recentRes?.data);
        newItems = mergeUnique(onlineItems, recentItems);
        rawHasMore = onlineItems.length >= pageSize || recentItems.length >= pageSize;
      } else {
        const [recentRes, searchRes] = await Promise.all([
          apiClient.get('/dashboard/recent', {
            params: { page: nextPage, size: pageSize, userId: resolvedUserId || undefined, gender: genderParam },
          }).catch(() => null),
          searchUsersMutationRef.current({
            sortBy: 'createdAt',
            gender: genderParam,
            page: nextPage,
            size: pageSize,
          }).catch(() => null),
        ]);
        const recentItems = parseUserCollection(recentRes?.data);
        const searchItems = parseUserCollection(searchRes);
        newItems = mergeUnique(recentItems, searchItems);
        rawHasMore = recentItems.length >= pageSize || searchItems.length >= pageSize;
      }

      if (!newItems || newItems.length === 0) {
        setHasMore(rawHasMore);
      } else {
        const selectedGender = filterByGender || 'straight_woman';
        const activeGenders =
          savedFilters?.gender ||
          (savedFilters?.showMe ? [savedFilters.showMe] : (showMe ? [showMe] : null));
        const [blockedUserIds, deletedAccountIds] = await Promise.all([
          getLocalBlockedUsers(resolvedUserId),
          getLocalDeletedAccounts(),
        ]);
        const needsEnglishLevel =
          Array.isArray(savedFilters?.englishLevel) && savedFilters.englishLevel.length > 0;
        const serverSideEthnicity =
          Array.isArray(savedFilters?.ethnicity) && savedFilters.ethnicity.length === 1;
        const needsEthnicity =
          !serverSideEthnicity &&
          Array.isArray(savedFilters?.ethnicity) &&
          savedFilters.ethnicity.length > 0;
        const needsLanguage =
          Array.isArray(savedFilters?.language) && savedFilters.language.length > 0;
        const localSavedFilters = serverSideEthnicity && savedFilters
          ? { ...savedFilters, ethnicity: [] }
          : savedFilters;
        let filterReadyNewItems = newItems;
        if (needsEnglishLevel || needsEthnicity || needsLanguage) {
          const preFiltered =
            hasFilters && savedFilters
              ? newItems.filter((item: any) =>
                  matchesSearchFilters(item, {
                    ...savedFilters,
                    englishLevel: [],
                    ethnicity: [],
                    language: [],
                  })
                )
              : newItems;

          filterReadyNewItems = await enrichProfilesWithFilterFields(preFiltered, {
            english: needsEnglishLevel,
            ethnicity: needsEthnicity,
            language: needsLanguage,
          });
        }

        const filteredByAttributes = hasFilters && localSavedFilters
          ? filterReadyNewItems.filter((item: any) => matchesSearchFilters(item, localSavedFilters))
          : filterReadyNewItems;
        const activeItems = filteredByAttributes.filter((item: any) => !isDeletedProfile(item, deletedAccountIds));
        const unblockedItems = activeItems.filter((item: any) => !isBlockedProfile(item, blockedUserIds));
        const genderMatched = unblockedItems.filter((item: any) =>
          matchesGenderSelection(item, selectedGender, activeGenders)
        );
        const invitable = keepInvitableProfiles(genderMatched);
        const radiusResult = applyRadiusFilter(
          invitable,
          savedFilters,
          userLocation,
          locationCoords,
          location
        );
        const finalItems = resolvedBackendUserId
          ? radiusResult.items.filter((item: any) => {
              const itemUserId = String(resolveProfileUserId(item) || '');
              return itemUserId && itemUserId !== String(resolvedBackendUserId);
            })
          : radiusResult.items;

        setProfiles((prev) => {
          const existingIds = new Set(prev.map((p) => String(resolveProfileUserId(p) || p.id)));
          const uniqueNew = dedupeProfiles(
            finalItems.filter((p) => !existingIds.has(String(resolveProfileUserId(p) || p.id)))
          );
          return [...prev, ...uniqueNew];
        });
        setPage(nextPage);
        setHasMore(rawHasMore);
      }
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  const { themeColors } = useTheme();
  const styles = React.useMemo(() => createStyles(themeColors), [themeColors]);

  if (loading) {
    return (
      <View style={[styles.loader, { backgroundColor: themeColors.background }]}>
        <ActivityIndicator size="large" color={themeColors.primary} />
      </View>
    );
  }

  const screenPadding = Spacing.screenPaddingHorizontal * 2;
  const gap = 12;
  const cardWidth = getCardWidth(columns, screenPadding, gap);
  const cardHeight = Math.round(Math.min(Math.max(cardWidth * 1.34, 220), width >= 600 ? 360 : 340));

  return (
    <FlatList
      style={styles.list}
      key={`userlist-cols-${columns}`}
      data={profiles}
      numColumns={columns}
      keyExtractor={(item, index) => {
        const id = resolveProfileUserId(item) || item?.userId || item?.id;
        return id !== undefined && id !== null && String(id).trim() !== ''
          ? `profile-${String(id)}`
          : `profile-row-${index}`;
      }}
      columnWrapperStyle={columns > 1 ? styles.row : undefined}
      contentContainerStyle={[
        styles.container,
        profiles.length === 0 && styles.emptyContainer,
        {
          backgroundColor: themeColors.background,
          paddingBottom: Math.max(insets.bottom, 16) + 110,
        },
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onEndReached={hasMore ? handleLoadMore : null}
      onEndReachedThreshold={0.2}
      ListFooterComponent={
        loadingMore && hasMore ? (
          <View style={{ paddingVertical: 16, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={themeColors.primary} />
          </View>
        ) : null
      }
      renderItem={({ item }) => {
        const profile = item?.profile || item;
        const rawName = String(
          profile?.name ||
          profile?.displayName ||
          item?.name ||
          item?.email?.split('@')[0] ||
          profile?.email?.split('@')[0] ||
          t('home.usercard.user')
        );
        const cleanName = rawName.replace(/,\s*\d+$/, '').trim();
        const dobCandidate = profile?.dob || item?.dob || profile?.dateOfBirth || item?.dateOfBirth;
        const computedAgeVal = dobCandidate ? getAgeFromDob(dobCandidate) : null;
        // Prefer the DOB-derived age so the card and the profile detail screen
        // always agree; fall back to the server age only when no DOB exists.
        const safeAge =
          computedAgeVal !== null && computedAgeVal > 0
            ? String(computedAgeVal)
            : profile?.age && Number(profile.age) > 0
            ? String(profile.age)
            : item?.age && Number(item.age) > 0
            ? String(item.age)
            : undefined;
        return (
          <UserCard
            id={resolveProfileUserId(item) ?? item.id}
            name={cleanName}
            age={safeAge}
            image={resolveHomeCardImage(item)}
            distance={resolveProfileDistance(
              item,
              displayDistanceAnchor,
              displayDistanceCity,
              {
                preferLocalAnchor: preferLocalDistance,
                ignoreBackendDistance,
              }
            )}
            isOnline={profile?.online === true}
            isNew={mode === 'newest'}
            profileData={item}
            cardWidth={cardWidth}
            cardHeight={cardHeight}
          />
        );
      }}
      ListEmptyComponent={
        loading ? null : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {t('home.userlist.no_profiles_found_try_adjusting_your_search_settings')}
            </Text>
            <TouchableOpacity
              style={styles.resetButton}
              activeOpacity={0.85}
              onPress={handleResetFilters}
            >
              <MaterialCommunityIcons name="reload" size={18} color="#FFFFFF" style={styles.resetIcon} />
              <Text style={styles.resetButtonText}>{t('home.userlist.reset_filters')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.refreshButton}
              activeOpacity={0.7}
              onPress={handleRefresh}
            >
              <Text style={styles.refreshButtonText}>{t('home.userlist.refresh')}</Text>
            </TouchableOpacity>
          </View>
        )
      }
    />
  );
};

export default UserList;

const createStyles = (colors: any) =>
  StyleSheet.create({
    list: {
      flex: 1,
    },
    row: {
      justifyContent: 'flex-start',
      gap: 12,
      paddingHorizontal: Spacing.screenPaddingHorizontal,
    },
    container: {
      paddingTop: Spacing.md,
      paddingBottom: 100,
      backgroundColor: colors.background,
    },
    emptyContainer: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    loader: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background,
    },
    emptyBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: Spacing.xl,
      paddingVertical: Spacing.xxl,
    },
    emptyTitle: {
      color: colors.textPrimary,
      fontWeight: '600',
      fontSize: 16,
      lineHeight: 24,
      textAlign: 'center',
      marginBottom: 24,
    },
    resetButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderRadius: 25,
      paddingVertical: 13,
      paddingHorizontal: 28,
      minWidth: 160,
    },
    resetIcon: {
      marginRight: 8,
    },
    resetButtonText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '700',
    },
    refreshButton: {
      marginTop: 18,
      paddingVertical: 10,
      paddingHorizontal: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    refreshButtonText: {
      color: colors.textSecondary,
      fontSize: 15,
      fontWeight: '600',
    },
  });

