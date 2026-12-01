import AsyncStorage from '@react-native-async-storage/async-storage';
import { AsyncStorageService } from './types/AsyncStorage';

export const USER_VERIFIED_KEY = 'user_identity_verified';

export const STORAGE_KEYS = {
  acceptedTerms: 'acceptedTerms',
  entryHomeScreen: 'entryHomeScreen',
  firstImageUploaded: 'firstImageUploaded',
  isLoggedIn: 'isLoggedIn',
  isSubscribed: 'isSubscribed',
  onboardingStep: 'onboardingStep',
  selectedGender: 'selectedGender',
  token: 'token',
  user: 'user',
  userData: 'user_data',
  userId: 'userId',
} as const;

const ONBOARDING_SCOPED_KEYS = {
  acceptedTerms: 'acceptedTermsBySubject',
  onboardingComplete: 'onboardingCompleteBySubject',
} as const;

const normalizeStoredString = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim();
  if (!normalized || normalized === 'null' || normalized === 'undefined') return null;
  return normalized;
};

export const decodeJwtPayload = (token: string | null | undefined) => {
  const normalizedToken = normalizeStoredString(token);
  if (!normalizedToken) {
    return null;
  }

  try {
    const [, payloadSegment] = normalizedToken.split('.');
    if (!payloadSegment) {
      return null;
    }

    const base64 = payloadSegment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const atobFn = (globalThis as any).atob;
    const bufferCtor = (globalThis as any).Buffer;
    const decoded =
      typeof atobFn === 'function'
        ? atobFn(padded)
        : bufferCtor?.from
          ? bufferCtor.from(padded, 'base64').toString('utf-8')
          : null;

    return decoded ? JSON.parse(decoded) : null;
  } catch (error) {
    return null;
  }
};

export const resolveStoredSessionSubject = async (): Promise<string | null> => {
  try {
    const token = await getAuthToken();
    const payload = decodeJwtPayload(token);
    return normalizeStoredString(payload?.sub || payload?.subject || null);
  } catch (error) {
    return null;
  }
};

const getScopedStorageKey = (baseKey: string, subject: string) => `${baseKey}:${subject}`;

const setScopedFlagForCurrentSubject = async (baseKey: string, value: string) => {
  const subject = await resolveStoredSessionSubject();
  if (!subject) {
    return;
  }

  await AsyncStorage.setItem(getScopedStorageKey(baseKey, subject), value);
};

export const restoreScopedOnboardingState = async (token: string | null | undefined) => {
  const payload = decodeJwtPayload(token);
  const subject = normalizeStoredString(payload?.sub || payload?.subject || null);

  if (!subject) {
    return {
      acceptedTerms: false,
      onboardingComplete: false,
    };
  }

  const [acceptedTermsValue, onboardingCompleteValue] = await AsyncStorage.multiGet([
    getScopedStorageKey(ONBOARDING_SCOPED_KEYS.acceptedTerms, subject),
    getScopedStorageKey(ONBOARDING_SCOPED_KEYS.onboardingComplete, subject),
  ]);

  return {
    acceptedTerms: acceptedTermsValue?.[1] === 'true',
    onboardingComplete: onboardingCompleteValue?.[1] === 'true',
  };
};

export const isLikelyFallbackSubjectId = (value: unknown): boolean => {
  const normalized = String(value || '').trim();
  const digits = normalized.replace(/\D/g, '');
  
  if (!digits || digits.length < 10 || digits.length > 14) {
    return false;
  }

  const startsWithMobilePrefix = /^[6-9]/.test(digits);
  const startsWithCountryCode = digits.startsWith('91') && digits.length >= 12;

  return startsWithMobilePrefix || startsWithCountryCode;
};

// In-memory cache to avoid async calls in synchronous isResolvedApiUserId
let _identityVerifiedCache = false;
let _verifiedUserIdCache: string | null = null;

export const setVerifiedIdentityCache = (userId: string) => {
  _identityVerifiedCache = true;
  _verifiedUserIdCache = userId;
};

export const initVerifiedIdentityCache = async () => {
  try {
    const [verified, storedId] = await AsyncStorage.multiGet([USER_VERIFIED_KEY, STORAGE_KEYS.userId]);
    if (verified?.[1] === 'true' && storedId?.[1]) {
      _identityVerifiedCache = true;
      _verifiedUserIdCache = storedId[1];
    }
  } catch (e) {}
};

export const isSameUserId = (a: unknown, b: unknown): boolean => {
  if (!a || !b) return false;
  const sA = String(a).toLowerCase().trim();
  const sB = String(b).toLowerCase().trim();
  if (sA === sB) return true;
  const numA = sA.replace(/\D/g, '');
  const numB = sB.replace(/\D/g, '');
  if (numA && numB && numA === numB) return true;
  if ((sA.length >= 3 && sB.endsWith(sA)) || (sB.length >= 3 && sA.endsWith(sB))) return true;
  return false;
};

export const isResolvedApiUserId = (value: unknown): boolean => {
  const normalized = String(value || '').trim();
  if (
    !normalized ||
    normalized === '0' ||
    normalized.toLowerCase() === 'null' ||
    normalized.toLowerCase() === 'undefined' ||
    normalized.toLowerCase() === 'nan'
  ) {
    return false;
  }

  // Backend userIds are alphanumeric / slug strings (e.g. SA1000, usr_man_101, usr_woman_201). Accept them as-is.
  if (/^[A-Za-z0-9_-]+$/.test(normalized) && /[A-Za-z]/.test(normalized)) {
    return true;
  }

  const numeric = Number(normalized);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return false;
  }

  // If it looks like a mobile number, only accept if identity has been verified
  if (isLikelyFallbackSubjectId(normalized)) {
    return _identityVerifiedCache && _verifiedUserIdCache === normalized;
  }

  return true;
};

export const normalizeTextValue = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim();
  if (!normalized || normalized === 'null' || normalized === 'undefined') return null;
  return normalized;
};

/**
 * Identity-scoped cache keys that must never survive a logout or an account
 * switch (photos, phone, telegram, flags, tombstones...).
 */
const GLOBAL_USER_CACHE_KEYS = [
  'onboardingImages',
  'profileImage',
  'deleted_image_uris',
  '@local_onboarding_photos',
];

export const clearUserScopedCache = async (uid?: string | null) => {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const clean = String(uid || '').trim();
    const digits = clean.replace(/\D/g, '');
    const suffixes = [clean, digits].filter(
      (value, index, arr) => Boolean(value) && arr.indexOf(value) === index,
    );

    const staleKeys = allKeys.filter((key) => {
      if (GLOBAL_USER_CACHE_KEYS.includes(key)) return true;
      return suffixes.some((suffix) => key.endsWith(`_${suffix}`));
    });

    if (staleKeys.length > 0) {
      await AsyncStorage.multiRemove(staleKeys);
    }
  } catch {}
};

export const clearAuthSession = async () => {
  const currentUid = (await AsyncStorage.getItem(STORAGE_KEYS.userId).catch(() => null)) || '';

  const keysToRemove = [
    STORAGE_KEYS.token,
    STORAGE_KEYS.userId,
    STORAGE_KEYS.isLoggedIn,
    STORAGE_KEYS.user,
    STORAGE_KEYS.userData,
    STORAGE_KEYS.isSubscribed,
    STORAGE_KEYS.selectedGender,
    'isSubscribed',
    '@subscription_plan',
    '@subscription_endDate',
    '@subscription_remainingDays',
    USER_VERIFIED_KEY,
    'userToken',
    'userMobile',
    'phoneNumber',
    'telegramUsername',
    '@telegram_username',
    'telegramLink',
    '@amara_telegram_disconnected',
    '@amara_phone_removed_global',
    // Personal profile identity cached outside the scoped keys. These must be
    // wiped on auth failure / account switch so the next account never
    // inherits the previous user's DOB, name, bio or profile attributes.
    'userDob',
    'name',
    'displayName',
    'userName',
    'bio',
    'userBio',
    'profileText',
    '@onboarding_bio',
    '@selfie_verified',
    '@amara_verified_selfie_photo',
    '@amara_active_location_coords',
    'userLat',
    'userLng',
    '@amara_last_physical_coords',
    '@search_filters',
    '@amara_height',
    '@amara_appearance',
    '@amara_body_type',
    '@amara_ethnicity',
    '@amara_smoking',
    '@amara_drinking',
    '@amara_looking_for',
    '@amara_languages',
    '@amara_english_level',
    '@amara_kid_count',
    '@amara_net_worth',
    'selectedGender',
    'userGender',
    'GenderOrientation',
    'gender',
    'current_user_gender',
    'oppositeGender',
    'showMe',
  ];

  if (currentUid) {
    keysToRemove.push(
      `user_gender_${currentUid}`,
      `user_phone_${currentUid}`,
      `user_telegram_${currentUid}`,
      `@telegram_username_${currentUid}`,
      `@amara_telegram_disconnected_${currentUid}`,
      `@amara_phone_removed_${currentUid}`,
      `isSubscribed_${currentUid}`,
      `@subscription_plan_${currentUid}`,
      `@subscription_endDate_${currentUid}`,
      `@subscription_remainingDays_${currentUid}`
    );
  }

  await AsyncStorage.multiRemove(keysToRemove).catch(() => {});
  // Photos/tombstones/phone are keyed by userId; drop them so the next login
  // never reuses another account's identity-scoped data.
  await clearUserScopedCache(currentUid);

  try {
    await AsyncStorageService.clearToken();
    await AsyncStorageService.clearUser();
  } catch (e) {}
};

export const clearOnboardingState = async () => {
  await AsyncStorage.multiRemove([
    STORAGE_KEYS.acceptedTerms,
    STORAGE_KEYS.entryHomeScreen,
    STORAGE_KEYS.onboardingStep,
    STORAGE_KEYS.selectedGender,
    STORAGE_KEYS.firstImageUploaded,
    STORAGE_KEYS.isSubscribed,
    '@subscription_plan',
    '@subscription_endDate',
    '@subscription_remainingDays',
    'GenderOrientation',
    'selectedGender',
    'userGender',
    'userDob',
    'displayName',
    'name',
    'userName',
    'password',
    'phoneNumber',
    'profileImage',
    'onboardingImages',
    'registerSessionId',
    '@amara_mock_images',
    '@amara_mock_current_user_id',
    '@onboarding_bio',
    '@amara_kid_count',
    '@amara_net_worth',
    '@selfie_verified',
    '@amara_verified_selfie_photo',
    '@amara_active_location_coords',
    'userLat',
    'userLng',
    '@amara_last_physical_coords',
    '@search_filters',
    'telegramUsername',
    '@telegram_username',
    'telegramLink',
    'bio',
    'profileText',
  ]);
};

export const clearFullSession = async () => {
  await clearAuthSession();
  await clearOnboardingState();
};

export const markTermsAccepted = async () => {
  await AsyncStorage.setItem(STORAGE_KEYS.acceptedTerms, 'true');
  await setScopedFlagForCurrentSubject(ONBOARDING_SCOPED_KEYS.acceptedTerms, 'true');
  const currentStep = await AsyncStorage.getItem(STORAGE_KEYS.onboardingStep);
  if (currentStep === 'Privacy') {
    await AsyncStorage.removeItem(STORAGE_KEYS.onboardingStep);
  }
};

export const completeOnboarding = async () => {
  await AsyncStorage.setItem(STORAGE_KEYS.entryHomeScreen, 'true');
  await setScopedFlagForCurrentSubject(ONBOARDING_SCOPED_KEYS.onboardingComplete, 'true');
  await AsyncStorage.removeItem(STORAGE_KEYS.onboardingStep);
};

export const markIdentityVerified = async (userId: string) => {
    if (!userId) return;
    try {
        await AsyncStorage.setItem(USER_VERIFIED_KEY, 'true');
        setVerifiedIdentityCache(userId);
        if (__DEV__) console.log('[session] Identity marked as VERIFIED for ID:', userId);
    } catch (e) {}
};

/**
 * Robustly retrieve the auth token from multiple storage sources.
 * Breaking circular dependency by moving this here!
 */
export const getAuthToken = async (): Promise<string | null> => {
  try {
    const secureToken = await AsyncStorageService.getToken();
    if (secureToken && secureToken !== 'null') return secureToken;
  } catch (e) {}

  try {
    const token = await AsyncStorage.getItem(STORAGE_KEYS.token);
    if (token && token !== '' && token !== 'null') {
      await AsyncStorageService.setToken(token);
      await AsyncStorage.multiRemove([STORAGE_KEYS.token, 'userToken']);
      return token;
    }
  } catch (e) {}

  try {
    const legacyToken = await AsyncStorage.getItem('userToken');
    if (legacyToken && legacyToken !== '' && legacyToken !== 'null') {
      await AsyncStorageService.setToken(legacyToken);
      await AsyncStorage.removeItem('userToken');
      return legacyToken;
    }
  } catch (e) {}

  try {
    const user = await AsyncStorageService.getUser();
    const token = user?.token || user?.data?.token || user?.accessToken || user?.jwt || user?.data?.accessToken || user?.data?.jwt;
    if (token) return token;
  } catch (e) {}

  try {
    const backup = await AsyncStorage.getItem(STORAGE_KEYS.userData);
    if (backup) {
      const parsed = JSON.parse(backup);
      const token = parsed?.token || parsed?.data?.token || parsed?.accessToken || parsed?.jwt || parsed?.data?.accessToken || parsed?.data?.jwt;
      if (token) return token;
    }
  } catch (e) {}

  return null;
};
