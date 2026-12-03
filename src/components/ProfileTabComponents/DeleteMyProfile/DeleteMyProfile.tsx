import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { accountApi } from '../../../api/accountApi';
import { AuthStorage } from '../../../api/authStorage';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootParamList } from '../../../utils/types/navigation.types';
import { colors } from '../../../constants/theme';

const DeleteMyProfile = () => {
  const navigation = useNavigation<StackNavigationProp<RootParamList>>();

  const handleDelete = async () => {
    Alert.alert(
      'Delete Profile',
      'Are you sure you want to permanently delete your profile? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const userIdNum = await AuthStorage.getUserId();
              if (userIdNum) {
                await accountApi.hardDelete(userIdNum);
              }
              await AuthStorage.clear();
              navigation.reset({
                index: 0,
                routes: [{ name: 'Login' }],
              });
            } catch (err: any) {
              Alert.alert(
                'Error',
                err?.response?.data?.message || 'Failed to delete your profile. Please try again.',
              );
            }
          },
        },
      ],
    );
  };

  return (
    <TouchableOpacity style={styles.container} activeOpacity={0.6} onPress={handleDelete}>
      <View style={styles.row}>
        <Ionicons name="trash-outline" size={24} color={colors.danger} style={styles.icon} />
        <Text style={styles.text}>Delete my profile</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color="#bbb" />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#f2f2f2',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    marginRight: 12,
  },
  text: {
    fontSize: 16,
    color: colors.danger,
  },
});

export default DeleteMyProfile;
