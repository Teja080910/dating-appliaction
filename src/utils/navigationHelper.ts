import { createNavigationContainerRef } from '@react-navigation/native';

export const navigationRef =
  typeof createNavigationContainerRef === 'function'
    ? createNavigationContainerRef<any>()
    : ({
        isReady: () => false,
        navigate: () => undefined,
      } as any);

/**
 * Switches to the Discover/Home tab using the nearest tab navigator.
 * Using navigate('Home') from a nested stack can push/reset the navigator and
 * produce a visible flash, so prefer jumpTo on the tab navigator when present.
 */
export function goToHomeTab(navigation: any, homeRouteName = 'Home'): void {
  if (!navigation) return;

  const candidates: any[] = [navigation];
  try {
    let parent = typeof navigation.getParent === 'function' ? navigation.getParent() : null;
    while (parent && candidates.length < 5) {
      candidates.push(parent);
      parent = typeof parent.getParent === 'function' ? parent.getParent() : null;
    }
  } catch {}

  for (const nav of candidates) {
    try {
      const state = typeof nav.getState === 'function' ? nav.getState() : null;
      const routeNames: string[] = Array.isArray(state?.routeNames) ? state.routeNames : [];
      const routes: any[] = Array.isArray(state?.routes) ? state.routes : [];
      const hasHome =
        routeNames.includes(homeRouteName) ||
        routes.some((route: any) => route?.name === homeRouteName);
      if (hasHome && typeof nav.jumpTo === 'function') {
        nav.jumpTo(homeRouteName);
        return;
      }
    } catch {}
  }

  try {
    navigation.navigate('BottomTabs', { screen: homeRouteName });
    return;
  } catch {}

  try {
    navigation.navigate(homeRouteName);
  } catch {}
}

export function navigate(name: string, params?: any) {
  if (navigationRef && typeof navigationRef.isReady === 'function' && navigationRef.isReady()) {
    navigationRef.navigate(name, params);
    return;
  }

  // If cold-starting from quit state, wait for navigation container to mount
  let attempts = 0;
  const maxAttempts = 40; // 4 seconds max (100ms * 40)
  const timer = setInterval(() => {
    attempts++;
    if (navigationRef && typeof navigationRef.isReady === 'function' && navigationRef.isReady()) {
      clearInterval(timer);
      try {
        navigationRef.navigate(name, params);
      } catch (e) {
        console.warn('⚠️ [Navigation] Deferred navigation failed:', e);
      }
    } else if (attempts >= maxAttempts) {
      clearInterval(timer);
      console.warn('⚠️ [Navigation] Deferred navigation timed out waiting for NavigationContainer');
    }
  }, 100);
}

