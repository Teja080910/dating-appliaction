import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import apiClient, { toApiUserId } from './apiClient';
import { getUserId } from '../utils/sessionHelper';
import { getAuthSession, isResolvedApiUserId } from '../utils/session';

const getApiErrorMessage = (err: any, fallback = 'Request failed') =>
  err?.response?.data?.message ||
  err?.response?.data?.error ||
  (typeof err?.response?.data === 'string' ? err.response.data : null) ||
  err?.message ||
  fallback;

export interface NormalizedSubscriptionStatus {
  active: boolean;
  plan: string | null;
  startDate: string | null;
  endDate: string | null;
  priorityHandoff?: boolean;
  eliteBadge?: boolean;
  dailyRequestLimit?: number | null;
  remainingDays?: number;
  durationDays?: number;
  raw: any;
}

const normalizeSubscriptionStatus = (payload: any): NormalizedSubscriptionStatus | null => {
  const source =
    (payload && typeof payload === 'object' && payload.data && typeof payload.data === 'object'
      ? payload.data
      : payload) || {};

  const endDate = source?.endDate ? String(source.endDate) : null;
  const isExpired = endDate ? new Date(endDate).getTime() <= Date.now() : false;

  const rawActive = Boolean(
    source?.active ??
    source?.isActive ??
    source?.subscribed ??
    source?.isSubscribed ??
    (typeof source?.status === 'string' &&
      String(source.status).trim().toUpperCase() === 'ACTIVE'),
  );

  const active = rawActive && !isExpired;

  const rawPlan = source?.plan
    ? String(source.plan).toUpperCase()
    : source?.type
      ? String(source.type).toUpperCase()
      : source?.planType
        ? String(source.planType).toUpperCase()
        : null;

  const plan =
    rawPlan === 'BASIC' || rawPlan === 'STANDARD'
      ? 'STANDARD'
      : rawPlan === 'GOLD' || rawPlan === 'PREMIUM'
      ? 'PREMIUM'
      : rawPlan === 'ELITE' || rawPlan === 'YEARLY'
      ? 'ELITE'
      : rawPlan;

  const remainingDays =
    source?.remainingDays != null
      ? Number(source.remainingDays)
      : source?.daysRemaining != null
      ? Number(source.daysRemaining)
      : endDate
      ? Math.max(0, Math.ceil((new Date(endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
      : 0;

  const dailyRequestLimit =
    source?.dailyRequestLimit != null
      ? Number(source.dailyRequestLimit)
      : plan === 'STANDARD'
      ? 10
      : plan === 'PREMIUM'
      ? 20
      : plan === 'ELITE'
      ? null
      : 10;

  const durationDays =
    source?.durationDays != null
      ? Number(source.durationDays)
      : plan === 'STANDARD'
      ? 120
      : plan === 'PREMIUM'
      ? 180
      : 365;

  return {
    active,
    plan,
    startDate: source?.startDate ? String(source.startDate) : null,
    endDate,
    priorityHandoff: Boolean(source?.priorityHandoff),
    eliteBadge: Boolean(source?.eliteBadge),
    dailyRequestLimit,
    remainingDays,
    durationDays,
    raw: payload,
  };
};

const normalizeRazorpayResponse = (payload: any) => {
  if (!payload) {
    return {};
  }

  if (Array.isArray(payload)) {
    return payload[0] ?? {};
  }

  if (typeof payload === 'string') {
    return { message: payload };
  }

  if (payload && typeof payload === 'object') {
    const nestedData =
      payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
        ? payload.data
        : null;

    return {
      ...payload,
      ...(nestedData || {}),
      data: nestedData || payload.data,
    };
  }

  return {};
};

export const toBackendPlanName = (plan: unknown): string => {
  const p = String(plan || '').trim().toUpperCase();
  if (p === 'STANDARD' || p === 'MONTHLY' || p === 'BASIC' || p === 'SILVER') return 'STANDARD';
  if (p === 'PREMIUM' || p === 'GOLD' || p === 'VIP') return 'PREMIUM';
  if (p === 'ELITE' || p === 'YEARLY' || p === 'ANNUAL' || p === 'PLATINUM') return 'ELITE';
  return p || 'STANDARD';
};

export interface BackendSubscriptionPlan {
  plan: string;
  displayName: string;
  price: number;
  durationDays: number;
  dailyRequestLimit: number | null;
  unlimited: boolean;
  limitLabel: string;
  tagline: string;
  description: string;
  worldwideSearch: boolean;
  eliteBadge: boolean;
  priorityHandoff: boolean;
  popular: boolean;
  bestValue: boolean;
}

export interface ClientSubscriptionPlan {
  id: string;
  canonicalId: string;
  type: string;
  label: string;
  name: string;
  price: string;
  priceAvailable: boolean;
  amount: number;
  unit: string;
  billedText: string;
  subText: string;
  durationDays: number;
  dailyRequestLimit: number | null;
  unlimited: boolean;
  limitLabel: string;
  contactView: string;
  tagline: string;
  description: string;
  worldwideSearch: boolean;
  eliteBadge: boolean;
  priorityHandoff: boolean;
  popular: boolean;
  bestValue: boolean;
  badge?: 'POPULAR' | 'BEST VALUE' | string;
}

export const normalizeBackendPlan = (item: any): ClientSubscriptionPlan => {
  const planCode = toBackendPlanName(item?.plan || item?.id || item?.type || 'STANDARD');
  const displayName = item?.displayName || item?.name || item?.label || planCode;

  // Prices come only from the backend. Never invent a price when the DB value
  // is missing or zero; the UI shows "Price unavailable" and disables checkout.
  const rawPrice = item?.price ?? item?.amount;
  const parsedPrice =
    typeof rawPrice === 'number'
      ? rawPrice
      : Number(String(rawPrice ?? '').replace(/[^0-9.]/g, ''));
  const priceAvailable = Number.isFinite(parsedPrice) && parsedPrice > 0;
  const amount = priceAvailable ? parsedPrice : 0;

  const parsedDuration = Number(item?.durationDays);
  const durationDays =
    Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : 0;
  const billedText = durationDays > 0 ? `${durationDays} Days` : 'Duration unavailable';

  const unlimited = item?.unlimited === true;
  const numericDailyLimit =
    item?.dailyRequestLimit != null ? Number(item.dailyRequestLimit) : null;
  const hasNumericDailyLimit =
    numericDailyLimit !== null &&
    Number.isFinite(numericDailyLimit) &&
    numericDailyLimit >= 0;
  const limitLabel = unlimited
    ? 'Unlimited requests'
    : hasNumericDailyLimit
    ? `${numericDailyLimit} request${numericDailyLimit === 1 ? '' : 's'}/day`
    : item?.limitLabel || 'Limit unavailable';
  const contactView = unlimited
    ? 'UNLIMITED'
    : hasNumericDailyLimit
    ? String(numericDailyLimit)
    : '';
  const popular = Boolean(item?.popular);
  const bestValue = Boolean(item?.bestValue);

  return {
    id: planCode,
    canonicalId: planCode,
    type: planCode,
    label: displayName,
    name: displayName,
    price: priceAvailable ? `₹${amount}` : 'Price unavailable',
    priceAvailable,
    amount,
    unit: '',
    billedText,
    subText: limitLabel,
    durationDays,
    dailyRequestLimit: unlimited ? null : hasNumericDailyLimit ? numericDailyLimit : null,
    unlimited,
    limitLabel,
    contactView,
    tagline: item?.tagline || '',
    description: item?.description || '',
    worldwideSearch: Boolean(item?.worldwideSearch),
    eliteBadge: Boolean(item?.eliteBadge),
    priorityHandoff: Boolean(item?.priorityHandoff),
    popular,
    bestValue,
    badge: popular ? 'POPULAR' : bestValue ? 'BEST VALUE' : undefined,
  };
};

/**
 * Resolves the daily request limit for a plan from the live plans API.
 * `null` means unlimited. The last argument is used only when the plans
 * payload does not contain the plan (for example, while it is still loading).
 */
export const resolvePlanDailyLimit = (
  plan: unknown,
  plans?: ClientSubscriptionPlan[] | null,
  fallbackLimit?: number | null,
): number | null => {
  const planCode = toBackendPlanName(plan || 'STANDARD');
  const planConfig = Array.isArray(plans)
    ? plans.find((item) => item.id === planCode)
    : null;

  if (planConfig) {
    if (planConfig.unlimited) {
      return null;
    }
    if (planConfig.dailyRequestLimit != null) {
      const limit = Number(planConfig.dailyRequestLimit);
      if (Number.isFinite(limit)) {
        return limit;
      }
    }
  }

  if (fallbackLimit !== undefined && fallbackLimit !== null) {
    return Number(fallbackLimit);
  }

  // No DB plan data and no status fallback: the limit is unknown.
  return null;
};

/**
 * Resolves the subscription duration from the live plans API so DB changes to
 * `durationDays` are reflected in locally cached end dates.
 */
export const resolvePlanDurationDays = (
  plan: unknown,
  plans?: ClientSubscriptionPlan[] | null,
): number => {
  const planCode = toBackendPlanName(plan || 'STANDARD');
  const planConfig = Array.isArray(plans)
    ? plans.find((item) => item.id === planCode)
    : null;
  const duration = Number(planConfig?.durationDays);

  if (Number.isFinite(duration) && duration > 0) {
    return duration;
  }

  // Unknown until the DB plans load.
  return 0;
};

export const fetchSubscriberPlans = async (): Promise<ClientSubscriptionPlan[]> => {
  try {
    const response = await apiClient
      .get('/subscriber/plans')
      .catch(() => apiClient.get('/subscription/plans'));

    const data = response?.data;
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.plans)
      ? data.plans
      : null;

    if (rawList && rawList.length > 0) {
      return rawList.map(normalizeBackendPlan);
    }
  } catch (err: any) {
    if (__DEV__) {
      console.warn('⚠️ [Subscription] Failed to fetch subscriber plans:', err?.message || err);
    }
  }

  // No hardcoded fallback plans: the paywall must use DB plans only.
  return [];
};

export const useSubscriberPlans = () => {
  return useQuery<ClientSubscriptionPlan[]>({
    queryKey: ['subscriber-plans'],
    queryFn: fetchSubscriberPlans,
    // Plan prices are backend-controlled and can change at any time. Do not
    // seed the cache with hardcoded defaults or treat them as fresh: always
    // fetch the latest values when the paywall is opened.
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
};

/**
 * Hook for Subscription & Payment (Razorpay)
 * Swagger: subscription-controller
 */
export const useSubscription = (userId?: string | null) => {
  const queryClient = useQueryClient();
  const plansQuery = useSubscriberPlans();
  const statusQueryKey = ['subscription-status', userId ? String(userId) : 'me'];
  const resolveBackendUserId = async () => {
    if (userId && isResolvedApiUserId(String(userId))) return String(userId);
    const stored = await getUserId();
    if (stored && isResolvedApiUserId(stored)) return stored;
    const session = await getAuthSession();
    if (session?.userId && isResolvedApiUserId(session.userId)) {
      return String(session.userId);
    }
    if (stored) return stored;
    return null;
  };

  const activateSubscription = useMutation({
    mutationFn: async ({
      uid,
      plan,
    }: {
      uid?: any;
      plan: string;
    }) => {
      const resolvedUserId = uid ? String(uid) : await resolveBackendUserId();
      const targetPlan = toBackendPlanName(plan);
      const payload = {
        userId: resolvedUserId,
        plan: targetPlan,
      };

      const response = await apiClient
        .post('/subscriber/activate', null, {
          params: payload,
        })
        .catch(() =>
          apiClient.post('/subscription/activate', null, {
            params: payload,
          })
        );

      const durationDays = resolvePlanDurationDays(targetPlan, plansQuery.data);
      await AsyncStorage.setItem('isSubscribed', 'true');
      await AsyncStorage.setItem('@subscription_plan', targetPlan);
      if (durationDays > 0) {
        const endDate = new Date(
          Date.now() + durationDays * 24 * 60 * 60 * 1000,
        ).toISOString();
        await AsyncStorage.setItem('@subscription_endDate', endDate);
        await AsyncStorage.setItem('@subscription_remainingDays', String(durationDays));
      }

      return response.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: statusQueryKey });
      await queryClient.invalidateQueries({ queryKey: ['subscription-remaining-days'] });
      await queryClient.invalidateQueries({ queryKey: ['myProfile'] });
      await queryClient.invalidateQueries({ queryKey: ['profile-me'] });
    },
    onError: (err: any) => {
      console.warn('Activate Subscription Error:', getApiErrorMessage(err));
    },
  });

  const verifyPayment = useMutation({
    mutationFn: async ({
      orderId,
      paymentId,
      signature,
      plan,
      userId: customUserId,
    }: {
      orderId: string;
      paymentId: string;
      signature: string;
      plan?: string;
      userId?: string;
    }) => {
      const resolvedUserId = customUserId || (await resolveBackendUserId().catch(() => null));
      const targetPlan = toBackendPlanName(plan);
      const payload = {
        orderId,
        paymentId,
        signature,
        plan: targetPlan,
        ...(resolvedUserId ? { userId: resolvedUserId } : {}),
      };

      const response = await apiClient.post('/razorpay/verify', payload, {
        params: resolvedUserId ? { userId: resolvedUserId, plan: targetPlan } : { plan: targetPlan },
      });

      // Cache subscription locally using the DB-provided duration only.
      const durationDays = resolvePlanDurationDays(targetPlan, plansQuery.data);
      await AsyncStorage.setItem('isSubscribed', 'true');
      await AsyncStorage.setItem('@subscription_plan', targetPlan);
      if (durationDays > 0) {
        const endDate = new Date(
          Date.now() + durationDays * 24 * 60 * 60 * 1000,
        ).toISOString();
        await AsyncStorage.setItem('@subscription_endDate', endDate);
        await AsyncStorage.setItem('@subscription_remainingDays', String(durationDays));
      }
      return response.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: statusQueryKey });
      await queryClient.invalidateQueries({ queryKey: ['subscription-remaining-days'] });
      await queryClient.invalidateQueries({ queryKey: ['myProfile'] });
      await queryClient.invalidateQueries({ queryKey: ['profile-me'] });
    },
    onError: (err: any) => {
      console.warn('Verify Payment Error:', getApiErrorMessage(err));
    },
  });

  const subStatus = useQuery({
    queryKey: statusQueryKey,
    queryFn: async () => {
      const resolvedUserId = await resolveBackendUserId().catch(() => null);
      try {
        if (!resolvedUserId) {
          return normalizeSubscriptionStatus(null);
        }
        const response = await apiClient
          .get('/subscriber/status', {
            params: { userId: resolvedUserId },
          })
          .catch(() =>
            apiClient.get('/subscription/status', {
              params: { userId: resolvedUserId },
            })
          );

        const normalized = normalizeSubscriptionStatus(response?.data);
        if (normalized?.active) {
          await AsyncStorage.setItem('isSubscribed', 'true');
          await AsyncStorage.setItem(`isSubscribed_${resolvedUserId}`, 'true');
          if (normalized.plan) {
            await AsyncStorage.setItem('@subscription_plan', normalized.plan);
            await AsyncStorage.setItem(`@subscription_plan_${resolvedUserId}`, normalized.plan);
          }
          if (normalized.endDate) {
            await AsyncStorage.setItem('@subscription_endDate', normalized.endDate);
            await AsyncStorage.setItem(`@subscription_endDate_${resolvedUserId}`, normalized.endDate);
          }
          if (normalized.remainingDays != null) {
            await AsyncStorage.setItem('@subscription_remainingDays', String(normalized.remainingDays));
            await AsyncStorage.setItem(`@subscription_remainingDays_${resolvedUserId}`, String(normalized.remainingDays));
          }
          return normalized;
        }

        // The server explicitly reports no active subscription. Never revive a
        // stale local cache from a previous account/session.
        await AsyncStorage.multiRemove([
          'isSubscribed',
          '@subscription_plan',
          '@subscription_endDate',
          '@subscription_remainingDays',
          `isSubscribed_${resolvedUserId}`,
          `@subscription_plan_${resolvedUserId}`,
          `@subscription_endDate_${resolvedUserId}`,
          `@subscription_remainingDays_${resolvedUserId}`,
        ]);
        return normalized;
      } catch (err: any) {
        if (resolvedUserId) {
          const localSub = await AsyncStorage.getItem(`isSubscribed_${resolvedUserId}`);
          const localPlan = await AsyncStorage.getItem(`@subscription_plan_${resolvedUserId}`);
          const localEndDate = await AsyncStorage.getItem(`@subscription_endDate_${resolvedUserId}`);
          const isLocallyExpired = localEndDate ? new Date(localEndDate).getTime() <= Date.now() : false;

          if (localSub === 'true' && !isLocallyExpired) {
            const targetPlan = localPlan ? toBackendPlanName(localPlan) : 'STANDARD';
            const durationDays = resolvePlanDurationDays(targetPlan, plansQuery.data);
            const remainingDays = localEndDate
              ? Math.max(0, Math.ceil((new Date(localEndDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
              : durationDays;
            return {
              active: true,
              plan: targetPlan,
              startDate: null,
              endDate: localEndDate,
              priorityHandoff: targetPlan === 'PREMIUM' || targetPlan === 'ELITE',
              eliteBadge: targetPlan === 'ELITE',
              dailyRequestLimit: resolvePlanDailyLimit(targetPlan, plansQuery.data),
              remainingDays,
              durationDays,
              raw: { isSubscribed: true },
            };
          }
        }
        return normalizeSubscriptionStatus(null);
      }
    },
    retry: false,
  });

  const sendSubscriptionRequest = useMutation({
    mutationFn: async ({ senderId, receiverId }: { senderId?: string | number; receiverId: string | number }) => {
      const resolvedSenderId = senderId ? String(senderId) : await resolveBackendUserId();
      const response = await apiClient.post('/subscription/request', null, {
        params: {
          senderId: resolvedSenderId,
          receiverId: String(receiverId),
        },
      });
      return response.data;
    },
  });

  const respondSubscriptionRequest = useMutation({
    mutationFn: async ({ requestId, status }: { requestId: number | string; status: string }) => {
      const response = await apiClient.put('/subscription/respond', null, {
        params: {
          requestId,
          status,
        },
      });
      return response.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: statusQueryKey });
    },
  });

  const createOrder = useMutation({
    mutationFn: async ({ uid, plan }: { uid?: any; plan: string }) => {
      const resolvedUserId = uid ? String(uid) : await resolveBackendUserId();
      const targetPlan = toBackendPlanName(plan);

      const requestOrder = async (planToTry: string) => {
        const payload = {
          userId: String(resolvedUserId),
          plan: planToTry,
        };

        const response = await apiClient
          .post('/razorpay/create-order', payload)
          .catch(async (err: any) => {
            if (err?.response?.status === 404) {
              return apiClient.post('/order/create', payload);
            }
            throw err;
          });

        return normalizeRazorpayResponse(response.data);
      };

      try {
        return await requestOrder(targetPlan);
      } catch (err: any) {
        if (err?.response?.status === 400) {
          const alternatives = ['BASIC', 'GOLD', 'STANDARD', 'PREMIUM', 'ELITE']
            .filter((p) => p !== targetPlan);
          for (const alt of alternatives) {
            try {
              console.log(`[Subscription] Server rejected plan ${targetPlan}, retrying with ${alt}...`);
              return await requestOrder(alt);
            } catch (retryErr: any) {
              if (retryErr?.response?.status !== 400) throw retryErr;
            }
          }
        }
        throw err;
      }
    },
    onError: (err: any) => {
      console.warn('Create Order Error:', getApiErrorMessage(err));
    },
  });

  const razorpayWebhook = useMutation({
    mutationFn: async ({ signature, body }: { signature: string; body: string | Record<string, unknown> }) => {
      const response = await apiClient.post('/razorpay/webhook', body, {
        headers: {
          'X-Razorpay-Signature': String(signature).trim(),
          'Content-Type': 'application/json',
        },
      });
      return normalizeRazorpayResponse(response.data);
    },
    onError: (err: any) => {
      console.warn('Razorpay Webhook Error:', getApiErrorMessage(err));
    },
  });

  return {
    activateSubscription,
    verifyPayment,
    subscriptionStatus: subStatus.data,
    isLoadingStatus: subStatus.isLoading,
    isFetchingStatus: subStatus.isFetching,
    statusError: subStatus.error ? getApiErrorMessage(subStatus.error, 'Failed to load subscription status.') : null,
    refetchStatus: subStatus.refetch,
    sendSubscriptionRequest,
    respondSubscriptionRequest,
    createOrder,
    razorpayWebhook,

    plans: plansQuery.data || [],
    isLoadingPlans: plansQuery.isLoading,
    refetchPlans: plansQuery.refetch,
    usePlans: useSubscriberPlans,

    useSubscriptionStatus: () => subStatus,
    subscriptionDetails: () => subStatus,
  };
};

export const useRemainingDays = (userId?: string | null) => {
  const getRemainingDays = useQuery({
    queryKey: ['subscription-remaining-days', userId ? String(userId) : 'me'],
    queryFn: async () => {
      let resolvedUserId = userId;
      if (!resolvedUserId) {
        resolvedUserId = await getUserId().catch(() => null);
      }
      if (!resolvedUserId) {
        const session = await getAuthSession();
        resolvedUserId = session?.userId;
      }
      if (!resolvedUserId) return 0;

      const res = await apiClient.get('/subscriber/remaining-days', {
        params: { userId: resolvedUserId },
      });
      if (typeof res.data === 'number') {
        return res.data;
      }

      if (res.data && typeof res.data === 'object') {
        const value = Number((res.data as any).remainingDays ?? (res.data as any).days);
        return Number.isFinite(value) ? value : 0;
      }

      const value = Number(res.data);
      return Number.isFinite(value) ? value : 0;
    },
  });

  return { getRemainingDays, remainingDays: getRemainingDays.data ?? 0 };
};
