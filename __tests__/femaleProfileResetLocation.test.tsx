import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProfileScreen from '../src/screens/ProfileTab/ProfileScreen';
import AppContext from '../src/context/CreateGlobalStateContext';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
    setOptions: jest.fn(),
  }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));

jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('react-native-vector-icons/Feather', () => 'Feather');
jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn(),
  getString: jest.fn(),
}));

describe('Female profile settings', () => {
  let queryClient: QueryClient;

  beforeEach(async () => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await AsyncStorage.clear();
    await AsyncStorage.setItem('userId', 'usr_woman_reset_location');
    await AsyncStorage.setItem('userGender', 'woman');
  });

  it('shows Reset Location for female accounts', async () => {
    const mockContext: any = {
      isSubscribed: true,
      setIsSubscribed: jest.fn(),
      setPaywallVisible: jest.fn(),
      setViewMyProfile: jest.fn(),
      email: 'female@example.com',
      gender: 'woman',
      authUserId: 'usr_woman_reset_location',
    };

    let renderer: any;
    await act(async () => {
      renderer = ReactTestRenderer.create(
        <QueryClientProvider client={queryClient}>
          <AppContext.Provider value={mockContext}>
            <ProfileScreen />
          </AppContext.Provider>
        </QueryClientProvider>
      );
    });

    const rootStr = JSON.stringify(renderer.toJSON());
    expect(rootStr).toContain('Reset Location');
  });
});
