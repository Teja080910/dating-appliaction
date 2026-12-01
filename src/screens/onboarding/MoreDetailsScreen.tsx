import React, { useContext, useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  Platform,
  ScrollView,
  BackHandler,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import Feather from 'react-native-vector-icons/Feather';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';

import EthnicitySelector from '../../components/MoreInfoTabComponents/EthnicitySelector';
import DoYouSmokeSelector from '../../components/MoreInfoTabComponents/DoYouSmokeSelector';
import KidsSelector from '../../components/MoreInfoTabComponents/KidsSelector';
import LookingForSelector from '../../components/MoreInfoTabComponents/LookingForSelector';
import NetWorthSelector from '../../components/MoreInfoTabComponents/NetWorthSelector';

import AppContext from '../../context/CreateGlobalStateContext';
import { Colors, Shadows, useTheme, type ThemeColors } from '../../theme';
import { useProfile } from '../../api/useProfile';
import { useLocation } from '../../api/useLocation';
import { resolveProfileLocation, shouldAutoFetchLocationForGender } from '../../utils/profileLocation';
import {
  useUserImages,
  mapImagesToSlots,
  getPhotoRejectionKind,
  getPhotoRejectionCopy,
  getUploadErrorMessage,
} from '../../api/useImages';
import apiClient from '../../api/apiClient';
import { getAuthSession, completeOnboarding } from '../../utils/session';
import {
  filterOutDeletedPhotoUris,
  findDeletedGalleryImages,
  readDeletedPhotoUris,
} from '../../utils/photoTombstones';
import { useAlert } from '../../components/AlertModal';
import { mockStore } from '../../mock/mockStore';
import { t, useTranslation } from '../../i18n';
import { filterSupportedLanguages } from '../../utils/languageHelper';
import { normalizeEthnicity } from '../../utils/ethnicity';
import { formatDateToDobString } from '../../utils/dateUtils';

const MoreDetailsScreen = ({ navigation }: any) => {
  useTranslation();
  const { themeColors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
  const { alert, AlertComponent } = useAlert();

  const {
    name,
    displayName,
    date,
    height,
    selectedAppearance,
    selectedBodyType,
    selectedLanguages,
    englishSkillLevel,
    selectedEthinicity,
    selectedSmoking,
    selectedDrinking,
    selectedLookingFor,
    selectedKids,
    selectedNetWorth,
    profileText,
    images,
    setImages,
    profileImage,
    profileImageUrl,
    selected,
    gender: contextGender,
    authUserId,
    verifiedSelfie,
    setLocation: setContextLocation,
    setLocationCoords,
  } = useContext(AppContext);

  const [loading, setLoading] = useState(false);
  const queryClient = useQueryClient();
  const { updateUser, updateBasic, updateDetails, updatePreferences, useMyProfile, genderOrientation } = useProfile();
  const { addLocation } = useLocation();
  const { getAllImages, uploadImage, deleteImage } = useUserImages();
  const profileQuery = useMyProfile(undefined);

  useFocusEffect(
    useCallback(() => {
      AsyncStorage.setItem('onboardingStep', 'MoreDetails');

      const onBackPress = () => {
        if (navigation.canGoBack()) {
          navigation.goBack();
        } else {
          navigation.replace('TellUsMore');
        }
        return true;
      };

      const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
      return () => backHandler.remove();
    }, [navigation]),
  );

  const handleBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.replace('TellUsMore');
    }
  };

  const resolveGenderOrientation = async (sel?: string | null) => {
    let candidate = sel || contextGender;
    if (!candidate) {
      try {
        const uid = (await AsyncStorage.getItem('userId')) || '';
        const scoped = uid ? await AsyncStorage.getItem(`user_gender_${uid}`) : null;
        const g1 = await AsyncStorage.getItem('selectedGender');
        const g2 = await AsyncStorage.getItem('userGender');
        candidate = scoped || g1 || g2;
      } catch {}
    }
    const clean = String(candidate || '').toLowerCase().trim();
    if (clean.includes('woman') || clean.includes('female') || clean === 'straight_woman') {
      return { gender: 'woman', orientation: 'straight' };
    }
    if (
      (clean.includes('man') && !clean.includes('woman')) ||
      (clean.includes('male') && !clean.includes('female')) ||
      clean === 'straight_man'
    ) {
      return { gender: 'man', orientation: 'straight' };
    }
    if (clean.includes('lgbtq')) {
      return { gender: 'lgbtqia', orientation: 'lgbtqia' };
    }
    return { gender: 'woman', orientation: 'straight' };
  };

  const normalizeTextValue = (value: unknown, fallback: string) => {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    return fallback;
  };

  const normalizeJoinedValues = (value: unknown, fallback: string) => {
    if (Array.isArray(value)) {
      const joined = value
        .map((item) => String(item || '').trim())
        .filter(Boolean)
        .join(', ');
      return joined || fallback;
    }
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    return fallback;
  };

  const finishAndGoToHome = async () => {
    try {
      await completeOnboarding();
    } catch {
      // ignore
    }
    navigation.reset({
      index: 0,
      routes: [{ name: 'BottomTabs' }],
    });
  };

  const handleSave = async () => {
    try {
      setLoading(true);

      const authSession = await getAuthSession();
      const hasToken = Boolean(authSession?.token);

      // 1. Calculate age & DOB
      const safeDate = date ? new Date(date) : new Date('2000-01-01');
      const today = new Date();
      let calculatedAge = today.getFullYear() - safeDate.getFullYear();
      const monthGap = today.getMonth() - safeDate.getMonth();
      if (
        monthGap < 0 ||
        (monthGap === 0 && today.getDate() < safeDate.getDate())
      ) {
        calculatedAge -= 1;
      }

      if (isNaN(calculatedAge) || calculatedAge < 18) {
        alert(
          t('onboarding.dobscreen.age_restriction', { defaultValue: 'Age Restriction' }),
          t('onboarding.dobscreen.you_must_be_at_least_18_years_old_to_register', {
            defaultValue: 'You must be at least 18 years old to register.',
          })
        );
        return;
      }

      const { gender, orientation } = await resolveGenderOrientation(selected);

      // Female profiles capture their current location as part of creation.
      // `resolveProfileLocation` asks for GPS permission and transparently
      // falls back to IP-based geolocation when it is denied/unavailable.
      const profileLocation = shouldAutoFetchLocationForGender(gender)
        ? await resolveProfileLocation()
        : null;

      // 2. Resolve stored bio if context empty
      let storedBio = profileText;
      if (!storedBio) {
        try {
          storedBio = (await AsyncStorage.getItem('@onboarding_bio')) || '';
        } catch {
          // ignore
        }
      }

      // 3. Resolve images
      let availableImages = (Array.isArray(images) ? images : []).filter(
        (img): img is string => typeof img === 'string' && img.trim().length > 0,
      );

      if (availableImages.length === 0) {
        try {
          const stored = await AsyncStorage.getItem('onboardingImages');
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed)) {
              availableImages = parsed.filter(
                (img): img is string =>
                  typeof img === 'string' && img.trim().length > 0,
              );
            }
          }
        } catch {
          // ignore
        }
      }

      // Never carry a photo the user explicitly removed back into the profile.
      // Context/storage can be rehydrated after removal, so filter every
      // source through the deletion tombstones before saving.
      const deletionUid =
        authSession?.userId || (await AsyncStorage.getItem('userId'));
      const deletedPhotoUris = await readDeletedPhotoUris(deletionUid);
      availableImages = filterOutDeletedPhotoUris(
        availableImages,
        deletedPhotoUris,
      );

      const uploadableImages = availableImages.filter(
        (image): image is string =>
          Boolean(image) && !String(image).startsWith('http'),
      );

      const firstImage =
        uploadableImages[0] ||
        availableImages[0] ||
        profileImage ||
        profileImageUrl ||
        null;

      const profilePhoto =
        firstImage && !String(firstImage).startsWith('http')
          ? {
              uri: firstImage,
              type: 'image/jpeg',
              name: 'profile.jpg',
            }
          : undefined;

      const storedName =
        (await AsyncStorage.getItem('name')) ||
        (await AsyncStorage.getItem('displayName')) ||
        (await AsyncStorage.getItem('userName'));
      const effectiveName = normalizeTextValue(
        displayName || name || storedName,
        t('home.usercard.user'),
      );

      // Store canonical values so profile display and Search Settings match.
      const englishLevels = ['Basic', 'Medium', 'Good', 'Very Good'];
      const englishLevelStr = englishLevels[englishSkillLevel || 0] || 'Basic';
      const ethnicityStr = normalizeEthnicity(selectedEthinicity);

      const storedSelfie = (await AsyncStorage.getItem('@selfie_verified')) === 'true';
      const isSelfieVerified = Boolean(verifiedSelfie || storedSelfie);

      // 4. Build Profile Data
      const profileData = {
        name: effectiveName,
        displayName: effectiveName,
        gender,
        orientation,
        age: calculatedAge,
        bio: normalizeTextValue(
          storedBio,
          'Hello, I am excited to meet new people here.',
        ),
        // Use local Y-M-D formatting. `toISOString()` converts to UTC and shifts
        // the birthday one day earlier for users in timezones ahead of UTC.
        dob: formatDateToDobString(safeDate),
        language: filterSupportedLanguages(selectedLanguages).join(', '),
        appearance: normalizeTextValue(selectedAppearance, t('profile.userdetails.attractive')),
        bodyType: normalizeTextValue(selectedBodyType, t('profile.userdetails.slim')),
        height: Number(height) || 165,
        englishLevel: englishLevelStr,
        ethnicity: normalizeTextValue(ethnicityStr, t('profile.userdetails.other')),
        lookingFor: normalizeJoinedValues(selectedLookingFor, t('profile.userdetails.relationship')),
        smoke: normalizeTextValue(selectedSmoking, t('profile.userdetails.no')),
        drink: normalizeTextValue(selectedDrinking, t('profile.userdetails.no')),
        kidCount: selectedKids || '',
        kids: selectedKids || '',
        netWorth: selectedNetWorth || '',
        photos: availableImages,
        verifiedSelfie: isSelfieVerified,
        selfieVerified: isSelfieVerified,
        ...(profileLocation
          ? {
              city: profileLocation.city,
              currentCity: profileLocation.city,
              state: profileLocation.state,
              country: profileLocation.country,
              latitude: profileLocation.latitude,
              longitude: profileLocation.longitude,
              lat: profileLocation.latitude,
              lng: profileLocation.longitude,
            }
          : {}),
      };

      // 5. Build Details and Prefs Payloads
      const detailsPayload = {
        language: filterSupportedLanguages(selectedLanguages).join(', '),
        appearance: selectedAppearance || '',
        bodyType: selectedBodyType || '',
        height: Number(height) || 165,
        englishLevel: englishLevelStr,
        ethnicity: ethnicityStr,
        kidCount: selectedKids || '',
        netWorth: selectedNetWorth || '',
      };

      const prefsPayload = {
        lookingFor: normalizeJoinedValues(selectedLookingFor, t('profile.userdetails.relationship')),
        smoke: selectedSmoking || '',
        drink: selectedDrinking || '',
        ethnicity: ethnicityStr,
      };

      // 6. Save persistent locals and mockStore
      const onboardingUid =
        authSession?.userId ||
        (await AsyncStorage.getItem('userId')) ||
        (await mockStore.getCurrentUserId());

      const localEntries: [string, string][] = [
        ['name', effectiveName],
        ['displayName', effectiveName],
        ['bio', profileData.bio],
        ['@onboarding_bio', profileData.bio],
        ['userDob', profileData.dob],
        ['@amara_height', String(profileData.height)],
        ['@amara_appearance', selectedAppearance || ''],
        ['@amara_body_type', selectedBodyType || ''],
        ['@amara_ethnicity', ethnicityStr],
        ['@amara_smoking', selectedSmoking || ''],
        ['@amara_drinking', selectedDrinking || ''],
        ['@amara_looking_for', JSON.stringify(selectedLookingFor || [])],
        ['@amara_languages', JSON.stringify(selectedLanguages || [])],
        ['@amara_english_level', String(englishSkillLevel || 0)],
        ['@amara_kid_count', selectedKids || ''],
        ['@amara_net_worth', selectedNetWorth || ''],
      ];

      if (profileLocation) {
        localEntries.push(
          ['@amara_user_city', profileLocation.city],
          ['@amara_user_country', profileLocation.country],
          ['userCity', profileLocation.city],
          ['userCountry', profileLocation.country],
          ['userState', profileLocation.state],
          ['userLat', String(profileLocation.latitude)],
          ['userLng', String(profileLocation.longitude)],
          [
            '@amara_active_location_coords',
            JSON.stringify({
              lat: profileLocation.latitude,
              lng: profileLocation.longitude,
            }),
          ],
        );
      }

      // Keep the user-scoped DOB in sync with the global one so account
      // switching/offline reads never diverge (Edit Profile writes both).
      if (onboardingUid) {
        localEntries.push([`user_dob_${onboardingUid}`, profileData.dob]);
      }

      await AsyncStorage.multiSet(localEntries);

      if (profileLocation) {
        setContextLocation?.(`${profileLocation.city}, ${profileLocation.country}`);
        setLocationCoords?.({
          latitude: profileLocation.latitude,
          longitude: profileLocation.longitude,
        });
      }

      try {
        const uid = onboardingUid;
        if (uid) {
          await mockStore.saveProfile({
            userId: uid,
            ...profileData,
            ...detailsPayload,
            ...prefsPayload,
            photos: availableImages,
          });

          // Also save in persistent registered profiles cache so it immediately reflects in Discover
          try {
            const rawReg = await AsyncStorage.getItem('@amara_registered_profiles');
            const regList: any[] = rawReg ? JSON.parse(rawReg) : [];
            const exists = regList.findIndex((p) => String(p.userId) === String(uid));
            const newEntry = {
              ...profileData,
              ...detailsPayload,
              ...prefsPayload,
              userId: uid,
              id: uid,
              photos: availableImages,
              photo: availableImages[0] || '',
              profileImageUrl: availableImages[0] || '',
              createdAt: new Date().toISOString(),
              online: true,
            };
            if (exists >= 0) {
              regList[exists] = { ...regList[exists], ...newEntry };
            } else {
              regList.unshift(newEntry);
            }
            await AsyncStorage.setItem('@amara_registered_profiles', JSON.stringify(regList));
          } catch {}
        }
      } catch (err) {
        console.warn('[MoreDetails] mockStore profile save error:', err);
      }

      // 7. Submit to backend if token available
      if (hasToken) {
        try {
          const uid =
            authSession?.userId ||
            (await AsyncStorage.getItem('userId')) ||
            (await mockStore.getCurrentUserId());

          // Upload any local gallery images first so backend gallery count >= 3.
          // A rejected photo (no face / it isn't the verified person) must stop
          // onboarding with an explanation instead of being silently dropped.
          if (uploadableImages.length > 0) {
            const uploadResults = await Promise.allSettled(
              uploadableImages.map((uri, i) =>
                uploadImage.mutateAsync({
                  photo: { uri, name: `gallery_${i + 1}.jpg`, type: 'image/jpeg' },
                }),
              ),
            );

            const failedUpload = uploadResults.find(
              (result): result is PromiseRejectedResult => result.status === 'rejected',
            );

            if (failedUpload) {
              const uploadError = failedUpload.reason;
              const rejectionKind = getPhotoRejectionKind(uploadError);
              const copy = rejectionKind
                ? getPhotoRejectionCopy(rejectionKind, t)
                : {
                    title: t('profile.profilephotogrid.upload_failed'),
                    message:
                      getUploadErrorMessage(uploadError) ||
                      uploadError?.message ||
                      t('profile.additionaluploadsection.failed_to_upload_image_to_server'),
                  };

              console.warn('[MoreDetails] Photo upload rejected:', copy.message);
              alert(copy.title, copy.message, undefined, { force: true });
              return;
            }
          }

          // A photo removed during onboarding must be deleted from the server
          // gallery too. The earlier removal may have happened before the
          // backend image id was available, so reconcile against the live
          // gallery now that the account definitely exists.
          if (uid && deletedPhotoUris.length > 0) {
            try {
              const gallery = await getAllImages.mutateAsync(String(uid));
              const staleGalleryImages = findDeletedGalleryImages(
                Array.isArray(gallery) ? gallery : [],
                deletedPhotoUris,
              );

              if (staleGalleryImages.length > 0) {
                await Promise.allSettled(
                  staleGalleryImages.map((image) =>
                    deleteImage.mutateAsync({
                      imageId: image.id ?? image.imageUrl,
                      imageUrl: image.imageUrl,
                      userId: String(uid),
                    }),
                  ),
                );
              }
            } catch (cleanupError) {
              console.warn(
                '[MoreDetails] Failed to reconcile removed onboarding photos:',
                cleanupError,
              );
            }
          }

          // Persist via both combined setup and granular update endpoints
          await Promise.allSettled([
            updateUser.mutateAsync({
              uid: uid ? String(uid) : undefined,
              dto: profileData,
              photo: profilePhoto,
            }),
            genderOrientation.mutateAsync({
              userId: uid ? String(uid) : undefined,
              gender: profileData.gender,
              orientation: profileData.orientation,
            }),
            apiClient.put('/profile/update', {
              userId: uid ? String(uid) : undefined,
              gender: profileData.gender,
              orientation: profileData.orientation,
            }),
            updateBasic.mutateAsync({
              userId: uid ? String(uid) : undefined,
              name: effectiveName,
              displayName: effectiveName,
              bio: profileData.bio,
              dob: profileData.dob,
              age: calculatedAge,
            }),
            updateDetails.mutateAsync({
              userId: uid ? String(uid) : undefined,
              ...detailsPayload,
            }),
            updatePreferences.mutateAsync({
              userId: uid ? String(uid) : undefined,
              ...prefsPayload,
            }),
            ...(profileLocation
              ? [
                  addLocation.mutateAsync({
                    city: profileLocation.city,
                    state: profileLocation.state,
                    country: profileLocation.country,
                    lat: profileLocation.latitude,
                    lng: profileLocation.longitude,
                  }),
                  apiClient.put('/profile/update', {
                    userId: uid ? String(uid) : undefined,
                    city: profileLocation.city,
                    country: profileLocation.country,
                    state: profileLocation.state,
                    latitude: profileLocation.latitude,
                    longitude: profileLocation.longitude,
                  }),
                ]
              : []),
          ]);

          // Invalidate and refetch cached profile queries
          await queryClient.invalidateQueries({ queryKey: ['myProfile'] });
          await queryClient.invalidateQueries({ queryKey: ['profileCompletion'] });
          profileQuery.refetch();
        } catch (err) {
          console.warn('[MoreDetails] Background sync warning:', err);
        }
      }

      await finishAndGoToHome();
    } catch (error: any) {
      console.warn('[MoreDetails] Save error:', error);
      // Fallback: allow finishing even if server is unreachable
      await finishAndGoToHome();
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={themeColors.background}
      />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Top Header: Back button & 8-step progress bar (Step 8 active) */}
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={handleBack}
            style={styles.backBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            activeOpacity={0.7}
          >
            <Feather name="chevron-left" size={28} color={isDark ? '#FFFFFF' : '#000000'} />
          </TouchableOpacity>
          <View style={styles.progressBarWrapper}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((stepNum) => (
              <View
                key={stepNum}
                style={[
                  styles.progressDash,
                  stepNum <= 8
                    ? { backgroundColor: themeColors.primary }
                    : { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#E5E7EB' },
                ]}
              />
            ))}
          </View>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Headline matching Image 4 */}
          <Text style={styles.heading}>{t('onboarding.moredetailsscreen.tell_us_more_about_yourself')}</Text>

          {/* Second half of About me components */}
          <EthnicitySelector />
          <DoYouSmokeSelector />
          <KidsSelector />
          <LookingForSelector />
          <NetWorthSelector />

          {/* Save / Done Button */}
          <View style={styles.bottomSection}>
            <TouchableOpacity
              style={styles.saveButton}
              onPress={handleSave}
              disabled={loading}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={[themeColors.primary, themeColors.secondary || themeColors.primary]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.saveGradient}
              >
                {loading ? (
                  <ActivityIndicator color={Colors.white} size="small" />
                ) : (
                  <Text style={styles.saveButtonText}>{t('more_info.savebutton.save')}</Text>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
      {AlertComponent}
    </View>
  );
};

const createStyles = (themeColors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: themeColors.background,
    },
    safeArea: {
      flex: 1,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    backBtn: {
      paddingRight: 12,
      paddingVertical: 4,
    },
    progressBarWrapper: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    progressDash: {
      flex: 1,
      height: 4,
      borderRadius: 2,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingBottom: 32,
    },
    heading: {
      fontSize: 24,
      fontWeight: '800',
      color: isDark ? '#FFFFFF' : '#0F172A',
      paddingHorizontal: 20,
      marginTop: 12,
      marginBottom: 10,
      letterSpacing: -0.3,
    },
    bottomSection: {
      paddingHorizontal: 20,
      marginTop: 28,
      alignItems: 'center',
    },
    saveButton: {
      width: '100%',
      borderRadius: 28,
      overflow: 'hidden',
      marginBottom: Platform.OS === 'ios' ? 8 : 16,
      ...Shadows.md,
    },
    saveGradient: {
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveButtonText: {
      color: Colors.white,
      fontSize: 17,
      fontWeight: '700',
    },
  });

export default MoreDetailsScreen;
