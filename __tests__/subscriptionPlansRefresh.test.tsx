import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('react-native-vector-icons/Ionicons', () => 'Icon');
jest.mock('react-native-razorpay', () => ({ open: jest.fn() }));
jest.mock('react-native-toast-message', () => ({ show: jest.fn() }));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
  multiRemove: jest.fn(() => Promise.resolve()),
  multiSet: jest.fn(() => Promise.resolve()),
}));

const mockRefetchPlans = jest.fn(() => Promise.resolve({ data: [] }));

jest.mock('../src/api/useSubscription', () => ({
  useSubscription: () => ({
    createOrder: { mutateAsync: jest.fn() },
    verifyPayment: { mutateAsync: jest.fn() },
    subscriptionStatus: { active: false, plan: null },
    refetchStatus: jest.fn(),
  }),
  useSubscriberPlans: () => ({
    data: [
      {
        id: 'PREMIUM',
        canonicalId: 'PREMIUM',
        type: 'PREMIUM',
        label: 'Premium',
        name: 'Premium',
        price: '₹499',
        amount: 499,
        unit: '',
        billedText: '180 Days',
        subText: '20 requests/day',
        durationDays: 180,
        dailyRequestLimit: 20,
        unlimited: false,
        limitLabel: '20 requests/day',
        contactView: '20',
        tagline: '',
        description: '',
        worldwideSearch: false,
        eliteBadge: false,
        priorityHandoff: false,
        popular: true,
        bestValue: false,
        badge: 'POPULAR',
      },
    ],
    refetch: mockRefetchPlans,
  }),
  toBackendPlanName: (p: string) => String(p || '').toUpperCase(),
}));

import SubscriptionModal from '../src/components/SubscriptionModal';
import AppContext from '../src/context/CreateGlobalStateContext';

describe('SubscriptionModal plan refresh', () => {
  beforeEach(() => {
    mockRefetchPlans.mockClear();
  });

  test('refetches backend plans whenever the paywall opens', async () => {
    const contextValue: any = {
      isSubscribed: false,
      setIsSubscribed: jest.fn(),
      gender: 'man',
    };

    let renderer: any;
    await act(async () => {
      renderer = ReactTestRenderer.create(
        <AppContext.Provider value={contextValue}>
          <SubscriptionModal visible={false} onClose={jest.fn()} />
        </AppContext.Provider>
      );
    });

    expect(mockRefetchPlans).not.toHaveBeenCalled();

    await act(async () => {
      renderer.update(
        <AppContext.Provider value={contextValue}>
          <SubscriptionModal visible={true} onClose={jest.fn()} />
        </AppContext.Provider>
      );
    });

    expect(mockRefetchPlans).toHaveBeenCalled();

    await act(async () => {
      renderer.unmount();
    });
  });
});
