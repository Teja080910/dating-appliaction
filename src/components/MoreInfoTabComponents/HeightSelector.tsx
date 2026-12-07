import React, { useContext } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Slider from '@react-native-community/slider';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import AppContext from '../../context/CreateGlobalStateContext';
import { useTheme } from '../../theme';
import { t, useTranslation } from '../../i18n';

const HeightSelector = () => {
  useTranslation();
  const { themeColors } = useTheme();
  const { height, setHeight, tempHeight, setTempHeight } = useContext(AppContext);
  const [dragHeight, setDragHeight] = React.useState<number | null>(null);

  const rawHeight = Number(dragHeight ?? height ?? tempHeight);
  const hasSelectedHeight = Number.isFinite(rawHeight) && rawHeight > 0;
  const effectiveHeight = hasSelectedHeight ? rawHeight : 171;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Icon name="ruler" size={22} color={themeColors.text} style={styles.headerIcon} />
        <View style={styles.textColumn}>
          <Text style={[styles.title, { color: themeColors.text }]}>{t('more_info.heightselector.your_height')}</Text>
          <Text style={[styles.valueText, { color: themeColors.textSecondary }]}>
            {hasSelectedHeight
              ? t('more_info.heightselector.cm', { currentHeight: effectiveHeight })
              : t('more_info.heightselector.select_your_height', {
                  defaultValue: 'Select your height',
                })}
          </Text>
        </View>
      </View>
      <View style={styles.sliderContainer}>
        <Slider
          style={styles.slider}
          minimumValue={120}
          maximumValue={220}
          step={1}
          minimumTrackTintColor={themeColors.primary}
          maximumTrackTintColor={themeColors.surfaceLight}
          thumbTintColor={themeColors.primaryLight}
          value={effectiveHeight}
          onValueChange={(value) => {
            const rounded = Math.round(value);
            setDragHeight(rounded);
            setTempHeight?.(rounded);
          }}
          onSlidingComplete={(value) => {
            const rounded = Math.round(value);
            setDragHeight(null);
            setTempHeight?.(rounded);
            setHeight(rounded);
          }}
        />
      </View>
    </View>
  );
};

export default HeightSelector;

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    marginTop: 16,
    marginBottom: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  headerIcon: {
    marginRight: 10,
    marginTop: 2,
  },
  textColumn: {
    flexDirection: 'column',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
  },
  valueText: {
    fontSize: 14.5,
    marginTop: 3,
    fontWeight: '500',
  },
  sliderContainer: {
    width: '100%',
    paddingVertical: 2,
  },
  slider: {
    width: '100%',
    height: 40,
  },
});
