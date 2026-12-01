import React, { useCallback, useContext, useEffect, useState } from 'react';
import { View, BackHandler, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import AppContext from '../../context/CreateGlobalStateContext';
import { getGender } from '../../utils/types/AsyncStorage';
import UserList from '../../components/HomeTabComponents/UserList';
import HomeHeader from '../../components/HomeTabComponents/HomeHeader';
import { Colors, useTheme } from '../../theme';
import { getBestEffortLocation } from '../../utils/geolocation';
import { reverseGeocodeCoordinates } from '../../utils/reverseGeocode';
import RequestsInboxScreen from '../RequestsTab/RequestsInboxScreen';
import apiClient from '../../api/apiClient';
import { getUserId } from '../../utils/sessionHelper';

const HomeScreen = () => {
  const { themeColors } = useTheme();
  const {
    oppositeGender,

    setOppositeGender,
    filter,
    setFilter,
    filteredProfiles,
    setFilteredProfiles,
    setShowMe,
    hydrateSavedFilters,
  } = useContext(AppContext);
  const [currentUserGender, setCurrentUserGender] = useState<'man' | 'woman' | null>(null);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    hydrateSavedFilters().catch(() => {});
  }, []);

  useEffect(() => {
    let isMounted = true;
    const fetchGender = async () => {
      try {
        const uid = await getUserId();
        const userScopedGender = uid ? await AsyncStorage.getItem(`user_gender_${uid}`).catch(() => null) : null;

        const [storedSelectedGender, storedUserGender, storedUser, storedUserData] = await Promise.all([
          getGender(),
          AsyncStorage.getItem('userGender'),
          AsyncStorage.getItem('user'),
          AsyncStorage.getItem('userData'),
        ]);

        let raw = userScopedGender || storedSelectedGender || storedUserGender || '';

        // If not explicit, check stored user objects
        if (!raw || raw === 'lgbtqia') {
          for (const jsonStr of [storedUser, storedUserData]) {
            if (jsonStr) {
              try {
                const parsed = JSON.parse(jsonStr);
                const candidate =
                  parsed?.gender ||
                  parsed?.user?.gender ||
                  parsed?.profile?.gender ||
                  parsed?.data?.gender ||
                  parsed?.data?.user?.gender;
                if (candidate) {
                  raw = String(candidate);
                  break;
                }
              } catch {}
            }
          }
        }

        // If still not definitively known or from another account, check live API profile
        if (!userScopedGender && uid) {
          try {
            const res = await apiClient
              .get(`/profile/me/${uid}`)
              .catch(() => apiClient.post('/profile/me', null, { params: { userId: uid } }))
              .catch(() => apiClient.get('/profile/me', { params: { userId: uid } }))
              .catch(() => apiClient.post('/profile/me', { userId: uid }))
              .catch(() => apiClient.get(`/profile/get/${uid}`))
              .catch(() => apiClient.get('/profile/get', { params: { userId: uid } }))
              .catch(() => apiClient.get(`/users/${uid}`))
              .catch(() => null);
            const apiGender =
              res?.data?.gender ||
              res?.data?.profile?.gender ||
              res?.data?.user?.gender ||
              res?.data?.data?.gender;
            if (apiGender) {
              raw = String(apiGender);
            }
          } catch {
            // fallback
          }
        }

        const clean = String(raw).toLowerCase();
        const isWomanUser = clean.includes('woman') || clean.includes('female');
        const isManUser = clean.includes('man') || clean.includes('male');

        if (isMounted) {
          if (isWomanUser) {
            setCurrentUserGender('woman');
            setOppositeGender('straight_man');
            setShowMe('straight_man');
            await AsyncStorage.setItem('selectedGender', 'straight_woman');
            await AsyncStorage.setItem('userGender', 'straight_woman');
            if (uid) {
              await AsyncStorage.setItem(`user_gender_${uid}`, 'straight_woman');
            }
          } else if (isManUser) {
            setCurrentUserGender('man');
            setOppositeGender('straight_woman');
            setShowMe('straight_woman');
            await AsyncStorage.setItem('selectedGender', 'straight_man');
            await AsyncStorage.setItem('userGender', 'straight_man');
            if (uid) {
              await AsyncStorage.setItem(`user_gender_${uid}`, 'straight_man');
            }
          } else {
            const fallback =
              (await AsyncStorage.getItem('userGender')) ||
              (await AsyncStorage.getItem('selectedGender')) ||
              'straight_woman';
            if (fallback.includes('woman') || fallback.includes('female')) {
              setCurrentUserGender('woman');
              setOppositeGender('straight_man');
              setShowMe('straight_man');
            } else {
              setCurrentUserGender('man');
              setOppositeGender('straight_woman');
              setShowMe('straight_woman');
            }
          }
        }
      } catch (err) {
        console.warn('Error resolving user gender:', err);
        if (isMounted) {
          const fallback =
            (await AsyncStorage.getItem('userGender')) ||
            (await AsyncStorage.getItem('selectedGender')) ||
            'straight_woman';
          if (fallback.includes('woman') || fallback.includes('female')) {
            setCurrentUserGender('woman');
            setOppositeGender('straight_man');
            setShowMe('straight_man');
          } else {
            setCurrentUserGender('man');
            setOppositeGender('straight_woman');
            setShowMe('straight_woman');
          }
        }
      }
    };
    fetchGender();
    return () => {
      isMounted = false;
    };
  }, [setOppositeGender]);

  // Refresh the physical position every time Discover becomes visible. This
  // keeps distance calculations correct after resetting filters or returning
  // from another screen.
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      const fetchLocation = async () => {
        try {
          const location = await getBestEffortLocation();
          if (!isMounted) return;
          if (!location) {
            setUserLocation((prev) => (prev === null ? prev : null));
            return;
          }
          setUserLocation((prev) => {
            if (
              prev &&
              Math.abs(prev.latitude - location.latitude) < 0.0001 &&
              Math.abs(prev.longitude - location.longitude) < 0.0001
            ) {
              // Avoid re-triggering the Discover fetch when the position has
              // not meaningfully changed.
              return prev;
            }
            return location;
          });
          // Cache the physical position so the first render on the next launch
          // can show real distances instead of falling back to city names.
          AsyncStorage.multiSet([
            ['userLat', String(location.latitude)],
            ['userLng', String(location.longitude)],
            [
              '@amara_last_physical_coords',
              JSON.stringify({
                latitude: location.latitude,
                longitude: location.longitude,
              }),
            ],
          ]).catch(() => {});
          if (location?.latitude && location?.longitude) {
            const uid = await getUserId();
            if (uid && isMounted) {
              // Keep the city/state/country populated so periodic location
              // refreshes do not replace the profile location with coords only.
              const address = await reverseGeocodeCoordinates(
                location.latitude,
                location.longitude,
              ).catch(() => null);

              apiClient.post(
                '/location/add',
                {
                  userId: uid,
                  city: address?.city,
                  state: address?.state,
                  country: address?.country,
                  latitude: location.latitude,
                  longitude: location.longitude,
                  lat: location.latitude,
                  lng: location.longitude,
                },
                { params: { userId: uid } }
              ).catch(() => null);
            }
          }
        } catch {
          // Location permission denied or unavailable
        }
      };
      fetchLocation();
      return () => {
        isMounted = false;
      };
    }, [])
  );

  useFocusEffect(
    useCallback(() => {
      AsyncStorage.setItem('entryHomeScreen', 'true');
      const onBackPress = () => {
        BackHandler.exitApp();
        return true;
      };
      const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
      return () => backHandler.remove();
    }, [])
  );

  const handleMenuPress = () => {
    console.log('Menu pressed');
  };

  const handleFilterChange = (nextFilter: 'online' | 'newest') => {
    setFilter(nextFilter);
  };

  // While resolving gender, show loading to prevent flashing browse screen to women
  if (currentUserGender === null) {
    return (
      <View style={[styles.container, styles.loadingContainer, { backgroundColor: themeColors.background }]}>
        <ActivityIndicator size="large" color={themeColors.primary} />
      </View>
    );
  }

  // PRD FR-16: The home screen for women shall not include browsing.
  // PRD FR-21: A woman's home screen shall show the requests she received, newest first.
  if (currentUserGender === 'woman') {
    return <RequestsInboxScreen />;
  }

  // PRD FR-12: The home screen for men shall show a list/grid of women's profiles only.
  return (
    <View style={[styles.container, { backgroundColor: themeColors.background }]}>
      <HomeHeader
        selectedFilter={filter}
        onFilterChange={handleFilterChange}
        onMenuPress={handleMenuPress}
      />
      {oppositeGender ? (
        <UserList
          filterByGender={oppositeGender}
          mode={filter}
          filteredProfiles={filteredProfiles}
          userLocation={userLocation}
        />
      ) : (
        <ActivityIndicator size="large" color={themeColors.primary} />
      )}
    </View>
  );
};


export default HomeScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});
