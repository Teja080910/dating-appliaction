import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockNavigation = {
  navigate: jest.fn(),
  replace: jest.fn(),
  goBack: jest.fn(),
  canGoBack: jest.fn(() => true),
};

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: { initialTab: 'pending' } }),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => {
    if (key === 'userGender' || key === 'selectedGender') return 'woman';
    return null;
  }),
  setItem: jest.fn(async () => null),
  multiGet: jest.fn(async () => []),
  multiSet: jest.fn(async () => null),
  multiRemove: jest.fn(async () => null),
  removeItem: jest.fn(async () => null),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 20, bottom: 20, left: 0, right: 0 }),
  SafeAreaView: ({ children }: any) => children,
}));

jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('react-native-vector-icons/Feather', () => 'Feather');
jest.mock('../src/components/NotificationBanner', () => 'NotificationBanner');
jest.mock('../src/utils/geolocation', () => ({
  getCurrentLocation: jest.fn(() =>
    Promise.resolve({ latitude: 12.7937, longitude: 77.5085 }),
  ),
}));

const mockRejectMutateAsync = jest.fn(async () => ({ status: 'success' }));
const mockRestoreMutateAsync = jest.fn(async () => ({
  status: 'success',
  data: { id: 'req_rejected_1', status: 'PENDING' },
}));
const mockRefreshAll = jest.fn(async () => undefined);

const rejectedRequest = {
  id: 'req_rejected_1',
  status: 'DECLINED',
  createdAt: '2026-11-02T10:00:00Z',
  updatedAt: '2026-11-03T10:00:00Z',
  sender: {
    id: 'usr_man_301',
    name: 'Maneesh',
    displayName: 'Maneesh',
    age: 37,
    photo: 'https://example.com/maneesh.jpg',
  },
};

const pendingRequest = {
  id: 'req_pending_1',
  status: 'PENDING',
  createdAt: '2026-11-04T10:00:00Z',
  sender: {
    id: 'usr_man_302',
    name: 'Amit',
    displayName: 'Amit',
    age: 44,
    photo: 'https://example.com/amit.jpg',
  },
};

jest.mock('../src/api/useConnection', () => ({
  useConnection: () => ({
    receivedList: {
      data: [rejectedRequest, pendingRequest],
      isLoading: false,
      isRefetching: false,
    },
    sentList: { data: [], isLoading: false, isRefetching: false },
    accept: { mutateAsync: jest.fn(), mutate: jest.fn(), isPending: false },
    reject: { mutateAsync: mockRejectMutateAsync, mutate: jest.fn(), isPending: false },
    restoreDeclined: {
      mutateAsync: mockRestoreMutateAsync,
      mutate: jest.fn(),
      isPending: false,
    },
    refreshAll: mockRefreshAll,
  }),
}));

import AppContext from '../src/context/CreateGlobalStateContext';
import RequestsInboxScreen from '../src/screens/RequestsTab/RequestsInboxScreen';

const textOf = (node: any): string => {
  const children = node?.props?.children;
  if (Array.isArray(children)) return children.join('');
  return String(children ?? '');
};

const pressNode = async (node: any) => {
  await act(async () => {
    await node.props.onPress();
  });
};

const pressAncestorOfText = async (renderer: any, label: string, exact = false) => {
  const textNode = renderer.root
    .findAllByType('Text')
    .find((node: any) =>
      exact ? textOf(node) === label : textOf(node).includes(label),
    );
  expect(textNode).toBeTruthy();

  let node = textNode;
  while (node && typeof node.props?.onPress !== 'function') {
    node = node.parent;
  }
  expect(node).toBeTruthy();
  await pressNode(node);
};

describe('Rejected invitations', () => {
  const renderScreen = async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    let renderer: any;
    await act(async () => {
      renderer = ReactTestRenderer.create(
        <QueryClientProvider client={queryClient}>
          <AppContext.Provider
            value={
              {
                gender: 'woman',
                isSubscribed: false,
                setViewMyProfile: jest.fn(),
                setCardUserName: jest.fn(),
                setCardUserAge: jest.fn(),
                setSelectedUserImage: jest.fn(),
                setPaywallVisible: jest.fn(),
              } as any
            }
          >
            <RequestsInboxScreen />
          </AppContext.Provider>
        </QueryClientProvider>,
      );
    });
    return renderer;
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('shows a rejected section with the declined invitation and undo action', async () => {
    const renderer = await renderScreen();
    const texts = renderer.root.findAllByType('Text').map((node: any) => textOf(node)) as string[];

    expect(texts.some((t) => t.includes('Rejected (1)'))).toBe(true);
    expect(texts.some((t) => t.includes('Maneesh, 37'))).toBe(true);
    expect(texts.some((t) => t === 'Rejected')).toBe(true);
    expect(texts.some((t) => t.includes('Declined by mistake?'))).toBe(true);
  });

  test('restores a declined invitation when "Declined by mistake?" is pressed', async () => {
    const renderer = await renderScreen();
    const undoButton = renderer.root.findAll(
      (node: any) =>
        node.props?.accessibilityLabel === 'Declined by mistake?' &&
        typeof node.props?.onPress === 'function',
    )[0];

    expect(undoButton).toBeTruthy();
    await pressNode(undoButton);

    expect(mockRestoreMutateAsync).toHaveBeenCalledWith('req_rejected_1');
  });

  test('rejected cards show no delete icon', async () => {
    const renderer = await renderScreen();
    const deleteButtons = renderer.root.findAll(
      (node: any) =>
        node.props?.accessibilityLabel === 'Delete invite' &&
        typeof node.props?.onPress === 'function',
    );

    expect(deleteButtons).toHaveLength(0);
  });

  test('pending tab bulk delete opens the same "Delete invite?" confirmation', async () => {
    const renderer = await renderScreen();

    await pressAncestorOfText(renderer, 'Select');
    await pressAncestorOfText(renderer, 'Amit');
    await pressAncestorOfText(renderer, 'Delete (1)');

    const texts = renderer.root.findAllByType('Text').map((node: any) => textOf(node)) as string[];
    expect(texts.some((t) => t === 'Delete invite?')).toBe(true);
    expect(texts.some((t) => t === 'This cannot be undone.')).toBe(true);

    await pressAncestorOfText(renderer, 'Delete', true);
    expect(mockRejectMutateAsync).toHaveBeenCalledWith('req_pending_1');
  });
});
