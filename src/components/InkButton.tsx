import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { YomuText } from './YomuText';
import { useYomuTheme } from '@/theme/theme';

type Props = {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  kind?: 'filled' | 'soft' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
};

export function InkButton({
  label,
  onPress,
  icon,
  kind = 'filled',
  loading,
  disabled,
}: Props) {
  const { colors } = useYomuTheme();
  const filled = kind === 'filled';
  const backgroundColor = filled
    ? colors.ink
    : kind === 'soft'
      ? colors.mossSoft
      : 'transparent';
  const color = filled ? colors.background : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor, opacity: disabled ? 0.45 : pressed ? 0.72 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} size="small" />
      ) : (
        <View style={styles.content}>
          {icon ? <Ionicons name={icon} size={17} color={color} /> : null}
          <YomuText variant="label" style={{ color }}>
            {label}
          </YomuText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
