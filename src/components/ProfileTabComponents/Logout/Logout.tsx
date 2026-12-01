import React, { useContext } from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useNavigation, CommonActions } from '@react-navigation/native';
import AppContext from '../../../context/CreateGlobalStateContext';
import { navigationRef } from '../../../utils/navigationHelper';
import { Colors, Spacing } from '../../../theme';
import { t, useTranslation } from '../../../i18n';

const Logout = () => {
  useTranslation();
  const navigation = useNavigation();
  const { logout, setLogin, setAuthUserId } = useContext(AppContext);

  const handleLogout = async () => {
    try {
      await logout();
      setLogin?.(false);
      setAuthUserId?.(null);
      if (navigationRef.isReady()) {
        navigationRef.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Login' }] }));
      } else {
        navigation.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: 'Login' }],
          })
        );
      }
    } catch (error) {
      console.error('Error logging out:', error);
    }
  };

  return (
    <TouchableOpacity 
      style={styles.container} 
      activeOpacity={0.6}
      onPress={handleLogout}
    >
      <Ionicons name="log-out-outline" size={24} color={Colors.error} />
      <Text style={styles.text}>{t('profile.logout.log_out')}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 14,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  text: {
    fontSize: 16,
    color: Colors.error,
    fontWeight: '600',
  },
});

export default Logout;
