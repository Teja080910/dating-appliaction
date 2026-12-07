import React, { useContext, useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  StatusBar,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Feather from 'react-native-vector-icons/Feather';
import LinearGradient from 'react-native-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useTheme, ThemeColors } from '../../theme';
import { useTranslation } from '../../i18n';
import { useAlert } from '../../components/AlertModal';
import AppContext from '../../context/CreateGlobalStateContext';
import { useLocation } from '../../api/useLocation';
import { getCurrentLocation } from '../../utils/geolocation';
import { reverseGeocodeCoordinates } from '../../utils/reverseGeocode';
import apiClient from '../../api/apiClient';

const STORAGE_CITY = '@amara_user_city';
const STORAGE_COUNTRY = '@amara_user_country';

const ResetLocationScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { themeColors, isDark } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
  const { alert, AlertComponent } = useAlert();
  const { location, setLocation } = useContext(AppContext);
  const { addLocation, useCurrentLocation } = useLocation();
  const { data: currentLocationData } = useCurrentLocation();

  const [city, setCity] = useState<string>('Udayapura');
  const [country, setCountry] = useState<string>('India');
  const [loading, setLoading] = useState<boolean>(false);

  // Initialize City & Country on mount
  useEffect(() => {
    const initLocation = async () => {
      try {
        const storedCity = await AsyncStorage.getItem(STORAGE_CITY);
        const storedCountry = await AsyncStorage.getItem(STORAGE_COUNTRY);

        if (storedCity && storedCountry) {
          setCity(storedCity);
          setCountry(storedCountry);
          return;
        }

        // Check backend current location
        if (currentLocationData?.city) {
          setCity(currentLocationData.city);
          setCountry(currentLocationData.country || 'India');
          return;
        }

        // Parse from AppContext location (e.g. "Mumbai, India")
        if (location && location.includes(',')) {
          const parts = location.split(',').map((p) => p.trim());
          if (parts[0] && parts[1]) {
            setCity(parts[0]);
            setCountry(parts[parts.length - 1]);
            return;
          }
        }
      } catch {}
    };

    void initLocation();
  }, [currentLocationData, location]);

  const handleResetLocation = async () => {
    try {
      setLoading(true);

      // 1. Fetch real GPS position (with network provider & IP fallback)
      const coords = await getCurrentLocation(true);

      // 2. Reverse geocode to City & Country
      const resolved = await reverseGeocodeCoordinates(coords.latitude, coords.longitude);
      const newCity = resolved.city || 'Udayapura';
      const newCountry = resolved.country || 'India';
      const newState = resolved.state || '';

      // 3. Update local state
      setCity(newCity);
      setCountry(newCountry);

      // 4. Update AsyncStorage & Global Context
      await AsyncStorage.multiSet([
        [STORAGE_CITY, newCity],
        [STORAGE_COUNTRY, newCountry],
        ['userCity', newCity],
        ['userCountry', newCountry],
        ['userState', newState],
        ['userLat', String(coords.latitude)],
        ['userLng', String(coords.longitude)],
      ]);
      setLocation(`${newCity}, ${newCountry}`);

      // 5. Sync with backend location API
      addLocation.mutate({
        city: newCity,
        state: newState,
        country: newCountry,
        lat: coords.latitude,
        lng: coords.longitude,
      });

      // 6. Sync coordinates & city with user profile
      apiClient
        .put('/profile/update', {
          city: newCity,
          country: newCountry,
          state: newState,
          latitude: coords.latitude,
          longitude: coords.longitude,
        })
        .catch(() => {});
    } catch (err: any) {
      alert(
        t('search.location.location_error'),
        t('profile.resetlocationscreen.could_not_fetch_your_current_gps_location_please')
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: themeColors.background }]}
    >
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={themeColors.background}
      />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          activeOpacity={0.7}
        >
          <Feather
            name="chevron-left"
            size={28}
            color={themeColors.text}
          />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: themeColors.text }]}>
          {t('profile.resetlocationscreen.reset_location')}
        </Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Location Icon Badge with Adorelle Signature Gradient */}
        <LinearGradient
          colors={[themeColors.primary, themeColors.secondary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.iconCircle}
        >
          <Icon name="map-marker" size={46} color="#FFFFFF" />
        </LinearGradient>

        {/* Section Headline */}
        <Text style={[styles.headline, { color: themeColors.text }]}>
          {t('profile.userdetails.your_location')}
        </Text>

        {/* Location Card styled with theme surface and subtle border */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: isDark ? themeColors.surface : themeColors.surfaceLight,
              borderColor: isDark ? 'rgba(124, 58, 237, 0.25)' : themeColors.borderLight,
            },
          ]}
        >
          {/* City Row */}
          <View style={styles.cardRow}>
            <Text style={[styles.cardLabel, { color: themeColors.textSecondary }]}>
              {t('profile.resetlocationscreen.city')}
            </Text>
            <Text style={[styles.cardValue, { color: themeColors.text }]}>
              {city}
            </Text>
          </View>

          {/* Card Divider */}
          <View
            style={[
              styles.cardDivider,
              { backgroundColor: themeColors.divider || (isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB') },
            ]}
          />

          {/* Country Row */}
          <View style={styles.cardRow}>
            <Text style={[styles.cardLabel, { color: themeColors.textSecondary }]}>
              {t('profile.resetlocationscreen.country')}
            </Text>
            <Text style={[styles.cardValue, { color: themeColors.text }]}>
              {country}
            </Text>
          </View>
        </View>

        {/* Explanation text */}
        <View style={styles.explanationContainer}>
          <Text style={[styles.explanationTitle, { color: themeColors.text }]}>
            {t('profile.resetlocationscreen.reset_your_location')}
          </Text>
          <Text
            style={[
              styles.explanationDesc,
              { color: themeColors.textSecondary },
            ]}
          >
            {t('profile.resetlocationscreen.only_do_this_if_youve_traveled')}
          </Text>
        </View>

        {/* Reset Location Action Button with Adorelle Gradient */}
        <TouchableOpacity
          style={[styles.resetButtonWrapper, loading && { opacity: 0.7 }]}
          onPress={handleResetLocation}
          disabled={loading}
          activeOpacity={0.85}
        >
          <LinearGradient
            colors={[themeColors.primary, themeColors.secondary]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.resetButtonGradient}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.resetButtonText}>{t('profile.resetlocationscreen.reset_location')}</Text>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </ScrollView>

      {AlertComponent}
    </SafeAreaView>
  );
};

export default ResetLocationScreen;

const createStyles = (themeColors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    backButton: {
      padding: 4,
      justifyContent: 'center',
      alignItems: 'center',
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    headerRightSpacer: {
      width: 36,
    },
    content: {
      paddingHorizontal: 24,
      alignItems: 'center',
    },
    iconCircle: {
      width: 92,
      height: 92,
      borderRadius: 46,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 40,
      marginBottom: 24,
      elevation: 6,
      shadowColor: themeColors.primary,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 12,
    },
    headline: {
      fontSize: 24,
      fontWeight: '700',
      textAlign: 'center',
      marginBottom: 32,
      letterSpacing: -0.3,
    },
    card: {
      width: '100%',
      borderRadius: 18,
      borderWidth: 1.5,
      overflow: 'hidden',
    },
    cardRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 18,
    },
    cardLabel: {
      fontSize: 16,
      fontWeight: '500',
    },
    cardValue: {
      fontSize: 16,
      fontWeight: '700',
    },
    cardDivider: {
      height: 1,
      width: '100%',
    },
    explanationContainer: {
      alignItems: 'center',
      marginTop: 44,
      marginBottom: 36,
      paddingHorizontal: 12,
    },
    explanationTitle: {
      fontSize: 16,
      fontWeight: '600',
      textAlign: 'center',
      marginBottom: 8,
    },
    explanationDesc: {
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center',
    },
    resetButtonWrapper: {
      width: '100%',
      height: 52,
      borderRadius: 26,
      overflow: 'hidden',
      elevation: 4,
      shadowColor: themeColors.primary,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 8,
    },
    resetButtonGradient: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 26,
    },
    resetButtonText: {
      color: '#FFFFFF',
      fontSize: 16.5,
      fontWeight: '700',
      letterSpacing: 0.2,
    },
  });
