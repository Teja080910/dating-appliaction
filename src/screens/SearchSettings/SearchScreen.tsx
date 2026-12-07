import { ScrollView, StyleSheet, View, Keyboard, Text, TouchableOpacity, Linking, StatusBar } from 'react-native';
import React, { useState, useMemo } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CommonActions, useFocusEffect } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import SearchSettingsHeader from '../../components/SearchSettingsComponents/SearchSettingHeader';
import AgeRangeSlider from '../../components/SearchSettingsComponents/AgeRange';
import DistanceSlider from '../../components/SearchSettingsComponents/DistanceRange';
import SearchWorldWide from '../../components/SearchSettingsComponents/SearchWorldWide';
import Location from '../../components/SearchSettingsComponents/Location';
import OnlineOnly from '../../components/SearchSettingsComponents/OnlineOnly';
import BodyHeight from '../../components/SearchSettingsComponents/BodyHeight';
import BodyType from '../../components/SearchSettingsComponents/BodyType';
import Appearance from '../../components/SearchSettingsComponents/Appearance';
import Languages from '../../components/SearchSettingsComponents/Languages';
import EnglishProficiency from '../../components/SearchSettingsComponents/EnglishProficiency';
import Ethnicity from '../../components/SearchSettingsComponents/Ethnicity';
import Smoke from '../../components/SearchSettingsComponents/Smoke';
import LookingFor from '../../components/SearchSettingsComponents/LookingFor';
import ShowMe from '../../components/SearchSettingsComponents/ShowMe';
import SaveResetButtons from '../../components/SearchSettingsComponents/SaveResetButtons';

import AppContext from '../../context/CreateGlobalStateContext';
import { useTheme, ThemeColors } from '../../theme';
import { useDiscovery } from '../../api/useDiscovery';
import apiClient from '../../api/apiClient';
import { getUserId } from '../../utils/sessionHelper';
import { clearAuthSession } from '../../utils/session';
import { checkLocationPermission, requestLocationPermission, getCurrentLocation } from '../../utils/geolocation';
import { normalizeEthnicityList } from '../../utils/ethnicity';
import { filterByRadius } from '../../utils/distanceHelper';
import {
  getSavedSearchFilters,
  saveSearchFilters,
  clearSavedSearchFilters,
  getActiveFilterCount,
  getLocalDeletedAccounts,
  isAgeFilterExplicit,
} from '../../utils/types/AsyncStorage';
import { isDeletedProfile } from '../../components/HomeTabComponents/UserList';
import { t, useTranslation } from '../../i18n';

const SearchScreen = ({ navigation }: any) => {
  useTranslation();
  const { themeColors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const [saving, setSaving] = useState(false);
  const [hasLocationPermission, setHasLocationPermission] = useState<boolean | null>(null);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);

  React.useEffect(() => {
    getCurrentLocation(false).then((loc) => {
      if (loc) setUserLocation(loc);
    }).catch(() => null);
  }, []);
  const { filterUsers } = useDiscovery();
  const {
    ageRange,
    setAgeRange,
    distanceRange,
    setDistanceRange,
    setIsChecked,
    isChecked,
    location,
    setLocation,
    locationCoords,
    setLocationCoords,
    setFilter,
    setFilteredProfiles,
    bodyHeight,
    setBodyHeight,
    searchLanguages,
    setSearchLanguages,
    englishProficiency,
    setEnglishProficiency,
    ethnicity,
    setEthnicity,
    lookingFor,
    setLookingFor,
    smokeFilter,
    setSmokeFilter,
    selectedOptions,
    setSelectedOptions,
    selectBodyTypes,
    setSelectBodyTypes,
    showMe,
    setShowMe,
    hydrateSavedFilters,
  } = React.useContext(AppContext);

  // Custom location coordinates take priority over device GPS so "search in
  // London" filters around London, not around where the phone physically is.

  const [filters, setFilters] = React.useState<any>(() => ({
    minAge: ageRange?.[0] ?? 18,
    maxAge: ageRange?.[1] ?? 40,
    hasExplicitAge: false,
    maxDistanceKm: Math.min(Math.max(Number(distanceRange) || 50, 5), 200),
    worldwide: isChecked || false,
    gender:
      showMe === 'both'
        ? ['Female', 'Male']
        : showMe === 'straight_man'
          ? ['Male']
          : ['Female'],
    minHeight: bodyHeight?.[0] ?? 120,
    maxHeight: bodyHeight?.[1] ?? 200,
    bodyType: selectBodyTypes || [],
    appearance: selectedOptions || [],
    language: searchLanguages || [],
    englishLevel: englishProficiency || [],
    ethnicity: ethnicity || [],
    lookingFor: lookingFor || [],
    smoke: smokeFilter,
    onlyOnline: false,
    hasExplicitDistance: false,
    page: 0,
    size: 20,
  }));

  React.useEffect(() => {
    let isMounted = true;
    const loadSaved = async () => {
      try {
        const resolvedUserId = await getUserId();
        const saved = await getSavedSearchFilters(resolvedUserId);
        if (saved && isMounted) {
          const savedEthnicity = normalizeEthnicityList(saved.ethnicity);
          setFilters((prev: any) => ({
            ...prev,
            ...saved,
            bodyType: saved.bodyType || prev.bodyType,
            appearance: saved.appearance || prev.appearance,
            language: saved.language || prev.language,
            englishLevel: saved.englishLevel || prev.englishLevel,
            ethnicity: savedEthnicity.length > 0 ? savedEthnicity : prev.ethnicity,
            lookingFor: saved.lookingFor || prev.lookingFor,
            hasExplicitAge: isAgeFilterExplicit(saved),
            gender:
              saved.gender ||
              (saved.showMe === 'both'
                ? ['Female', 'Male']
                : saved.showMe === 'straight_man'
                  ? ['Male']
                  : ['Female']),
          }));

          if (saved.minHeight !== undefined && saved.maxHeight !== undefined) {
            setBodyHeight([saved.minHeight, saved.maxHeight]);
          }
          if (saved.bodyType) setSelectBodyTypes(saved.bodyType);
          if (saved.appearance) setSelectedOptions(saved.appearance);
          if (saved.language) setSearchLanguages(saved.language);
          if (saved.englishLevel) setEnglishProficiency(saved.englishLevel);
          if (saved.ethnicity) setEthnicity(savedEthnicity);
          if (saved.lookingFor) setLookingFor(saved.lookingFor);
          if (saved.smoke !== undefined) setSmokeFilter(saved.smoke);
          if (saved.showMe) setShowMe(saved.showMe);

          if (
            isAgeFilterExplicit(saved) &&
            saved.minAge !== undefined &&
            saved.maxAge !== undefined
          ) {
            setAgeRange([saved.minAge, saved.maxAge]);
          }
          const savedRadius = saved.maxDistanceKm ?? saved.searchRadius ?? saved.radius;
          if (savedRadius !== undefined) {
            const normDist = Math.min(Math.max(Number(savedRadius) || 50, 5), 200);
            setDistanceRange(normDist);
            setFilters((prev: any) => ({
              ...prev,
              maxDistanceKm: normDist,
              searchRadius: normDist,
              radius: normDist,
            }));
          }
          if (saved.worldwide !== undefined) setIsChecked(saved.worldwide);
          if (saved.location) setLocation(saved.location);
        }
      } catch (err) {
        console.warn('Failed to load saved search filters:', err);
      }
    };

    loadSaved();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleSave = async () => {
    try {
      setSaving(true);
      Keyboard.dismiss();
      const resolvedUserId = await getUserId();
      // Use freshly resolved coordinates at save time so "Search near me"
      // reflects the current position, not the one captured when the screen opened.
      const liveCoords = await getCurrentLocation(false).catch(() => userLocation);
      const storedLocationType = await AsyncStorage.getItem('@amara_active_location_type').catch(
        () => null
      );
      // Custom location coords win over device GPS; otherwise ("Search near
      // me") prefer the freshly resolved device position.
      const searchCoords =
        storedLocationType === 'custom'
          ? locationCoords ?? liveCoords ?? userLocation
          : liveCoords ?? locationCoords ?? userLocation;
      // "Search near me" is only active when the user explicitly applied a
      // distance-based search while the GPS mode is selected.
      const nearMe =
        storedLocationType !== 'custom' && Boolean(filters.hasExplicitDistance);
      const effectiveMaxAge = Number(filters.maxAge) >= 55 ? 100 : filters.maxAge;
      const payload = {
        userId: resolvedUserId || undefined,
        minAge: filters.minAge,
        maxAge: effectiveMaxAge,
        minHeight: filters.minHeight,
        maxHeight: filters.maxHeight,
        bodyType: filters.bodyType,
        appearance: filters.appearance,
        language: filters.language,
        englishLevel: filters.englishLevel,
        ethnicity: normalizeEthnicityList(filters.ethnicity),
        lookingFor: filters.lookingFor,
        smoke: filters.smoke,
        maxDistanceKm: filters.maxDistanceKm,
        searchRadius: filters.maxDistanceKm,
        radius: filters.maxDistanceKm,
        worldwide: filters.worldwide,
        nearMe,
        gender: filters.gender,
        showMe: showMe,
        city: location,
        location: location,
        latitude: searchCoords?.latitude,
        longitude: searchCoords?.longitude,
        onlyOnline: filters.onlyOnline,
        sortBy: 'createdAt',
        page: 0,
        size: 100,
      };

      const ageExplicit = isAgeFilterExplicit(filters);
      const filterToPersist = {
        minAge: ageExplicit ? filters.minAge : undefined,
        maxAge: ageExplicit ? effectiveMaxAge : undefined,
        hasExplicitAge: ageExplicit,
        maxDistanceKm: filters.maxDistanceKm,
        searchRadius: filters.maxDistanceKm,
        radius: filters.maxDistanceKm,
        worldwide: filters.worldwide,
        nearMe,
        location: location,
        city: location,
        minHeight: filters.minHeight,
        maxHeight: filters.maxHeight,
        bodyType: filters.bodyType,
        appearance: filters.appearance,
        language: filters.language,
        englishLevel: filters.englishLevel,
        ethnicity: normalizeEthnicityList(filters.ethnicity),
        lookingFor: filters.lookingFor,
        smoke: filters.smoke,
        gender: filters.gender,
        showMe: showMe,
        onlyOnline: filters.onlyOnline,
        hasExplicitDistance: Boolean(filters.hasExplicitDistance),
        latitude: searchCoords?.latitude,
        longitude: searchCoords?.longitude,
      };

      const activeCount = getActiveFilterCount(filterToPersist);
      const isFilterActive = activeCount > 0;

      // Persist filters to AsyncStorage
      await saveSearchFilters(
        {
          ...filterToPersist,
          isFilterActive,
        },
        resolvedUserId
      );

      await hydrateSavedFilters(resolvedUserId);

      if (!isFilterActive) {
        setDistanceRange(50);
        setIsChecked(false);
        setFilteredProfiles(null);
        navigation.goBack();
        return;
      }

      // Let Discover load the saved filters with pagination (it also falls
      // back to the dashboard if the backend search returns nothing).
      setFilteredProfiles(null);

      setDistanceRange(Number(filters.maxDistanceKm) || 50);
      setIsChecked(Boolean(filters.worldwide));
      setFilter(filters.onlyOnline ? 'online' : 'newest');
      navigation.goBack();
    } catch (err: any) {
      console.warn('[SearchScreen] Apply filters error:', err);
      if (err?.response?.status === 401) {
        await clearAuthSession();
        navigation.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: 'Login' }],
          })
        );
      } else {
        navigation.goBack();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    // Synchronously reset all filter states on first click
    setFilters({
      minAge: 18,
      maxAge: 40,
      hasExplicitAge: false,
      maxDistanceKm: 50,
      worldwide: false,
      gender: [t('home.userlist.female')],
      minHeight: 120,
      maxHeight: 200,
      bodyType: [],
      appearance: [],
      language: [],
      englishLevel: [],
      ethnicity: [],
      lookingFor: [],
      smoke: undefined,
      onlyOnline: false,
      page: 0,
      size: 20,
    });
    setAgeRange([18, 40]);
    setDistanceRange(50);
    setBodyHeight([120, 200]);
    setSelectBodyTypes([]);
    setSelectedOptions([]);
    setSearchLanguages([]);
    setEnglishProficiency([]);
    setEthnicity([]);
    setLookingFor([]);
    setSmokeFilter(undefined);
    setShowMe('straight_woman');
    setFilters((prev: any) => ({ ...prev, gender: [t('home.userlist.female')] }));
    setIsChecked(false);
    setLocation(t('search.location.my_current_location'));
    setLocationCoords(null);
    setFilters((prev: any) => ({ ...prev, nearMe: false, hasExplicitDistance: false }));
    AsyncStorage.removeItem('@amara_active_location_coords').catch(() => {});
    AsyncStorage.setItem('@amara_active_location_type', 'gps').catch(() => {});
    setFilteredProfiles(null);

    // Clear saved storage in background
    getUserId()
      .then((resolvedUserId) => clearSavedSearchFilters(resolvedUserId))
      .catch((err) => console.warn('Failed to clear saved filters:', err));
  };

  useFocusEffect(
    React.useCallback(() => {
      let isMounted = true;
      const verifyPermission = async () => {
        try {
          const granted = await checkLocationPermission();
          if (isMounted) {
            setHasLocationPermission(granted);
          }
        } catch {
          if (isMounted) {
            setHasLocationPermission(false);
          }
        }
      };
      verifyPermission();
      return () => {
        isMounted = false;
      };
    }, [])
  );

  const handleEnableLocation = async () => {
    try {
      const granted = await requestLocationPermission();
      if (granted) {
        setHasLocationPermission(true);
        getCurrentLocation(true).catch(() => {});
      } else {
        Linking.openSettings();
      }
    } catch {
      Linking.openSettings();
    }
  };

  if (hasLocationPermission === false) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <SearchSettingsHeader onClose={() => navigation.goBack()} />
        <View style={styles.disabledLocationContainer}>
          <Icon name="map-marker-off-outline" size={68} color="#8E8E93" style={styles.disabledIcon} />
          <Text style={styles.disabledLocationText}>{t('search.searchscreen.please_enable_location_access_so_we_can_show_you_people_nearby')}</Text>
          <TouchableOpacity
            style={styles.enableLocationBtn}
            onPress={handleEnableLocation}
            activeOpacity={0.8}
          >
            <Text style={styles.enableLocationBtnText}>{t('search.searchscreen.enable_location')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={themeColors.background} />
      <SearchSettingsHeader onClose={() => navigation.goBack()} />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>
          {/* 1. Search radius (with integrated 5-200km and Worldwide toggle) */}
          <DistanceSlider
            onChange={(val: number) => {
              setDistanceRange(val);
              setFilters((prev: any) => ({ ...prev, maxDistanceKm: val, hasExplicitDistance: true }));
            }}
            onWorldwideToggle={(val: boolean) =>
              setFilters((prev: any) => ({ ...prev, worldwide: val }))
            }
          />

          {/* 2. Search location (Search near me / Custom location) */}
          <Location
            onNearMeSelected={() => {
              setIsChecked(false);
              setFilters((prev: any) => ({
                ...prev,
                worldwide: false,
                hasExplicitDistance: true,
              }));
            }}
          />

          {/* 3. Age range (18 – 55+) */}
          <AgeRangeSlider
            onChange={(min: number, max: number) => {
              setAgeRange([min, max]);
              setFilters((prev: any) => ({
                ...prev,
                minAge: min,
                maxAge: max,
                hasExplicitAge: true,
              }));
            }}
          />

          {/* 4. Height range (120 cm – 220 cm) */}
          <BodyHeight
            onChange={(min: number, max: number) => {
              setBodyHeight([min, max]);
              setFilters((prev: any) => ({ ...prev, minHeight: min, maxHeight: max }));
            }}
          />

          {/* 5. Body type */}
          <BodyType onChange={(value) => setFilters((prev: any) => ({ ...prev, bodyType: value }))} />

          {/* 6. Appearance */}
          <Appearance onChange={(value) => setFilters((prev: any) => ({ ...prev, appearance: value }))} />

          {/* 7. Languages */}
          <Languages onChange={(value) => setFilters((prev: any) => ({ ...prev, language: value }))} />

          {/* 8. English level */}
          <EnglishProficiency onChange={(value) => setFilters((prev: any) => ({ ...prev, englishLevel: value }))} />

          {/* 9. Race/ethnicity */}
          <Ethnicity onChange={(value) => setFilters((prev: any) => ({ ...prev, ethnicity: value }))} />

          {/* 10. Smoker */}
          <Smoke
            value={filters.smoke}
            onChange={(value) => setFilters((prev: any) => ({ ...prev, smoke: value }))}
          />

          {/* 11. What are you looking for? */}
          <LookingFor onChange={(value) => setFilters((prev: any) => ({ ...prev, lookingFor: value }))} />

          {/* 12. Show me (Women / Men) */}
          <ShowMe
            onChange={(value) => setFilters((prev: any) => ({ ...prev, gender: value }))}
          />
        </View>
      </ScrollView>

      <SaveResetButtons
        onSave={handleSave}
        onReset={handleReset}
        saving={saving}
      />
    </SafeAreaView>
  );
};

const createStyles = (themeColors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: themeColors.background,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: 16,
      paddingBottom: 140,
      backgroundColor: themeColors.background,
    },
    content: {
      width: '100%',
      paddingBottom: 24,
    },
    disabledLocationContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 36,
      paddingBottom: 80,
    },
    disabledIcon: {
      marginBottom: 24,
    },
    disabledLocationText: {
      fontSize: 16,
      fontWeight: '500',
      color: themeColors.textSecondary,
      textAlign: 'center',
      lineHeight: 24,
      marginBottom: 28,
      maxWidth: 290,
    },
    enableLocationBtn: {
      width: '72%',
      maxWidth: 260,
      backgroundColor: themeColors.primary,
      borderRadius: 25,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 2,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 4,
    },
    enableLocationBtnText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontWeight: '600',
      letterSpacing: 0.2,
    },
  });

export default SearchScreen;
