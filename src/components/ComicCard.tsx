import { Pressable, StyleSheet, View } from 'react-native';
import type { ComicSummary } from '@/domain/models';
import { Cover } from './Cover';
import { YomuText } from './YomuText';
import { useYomuTheme } from '@/theme/theme';

export function ComicCard({
  comic,
  width,
  onPress,
}: {
  comic: ComicSummary;
  width: number;
  onPress: () => void;
}) {
  const { colors } = useYomuTheme();
  const coverWidth = width - 16;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          width,
          opacity: pressed ? 0.76 : 1,
          backgroundColor: colors.elevated,
          borderColor: colors.line,
        },
      ]}
    >
      <View style={[styles.coverShadow, { shadowColor: colors.shadow }]}>
        <Cover uri={comic.coverUrl} width={coverWidth} radius={9} />
      </View>
      <YomuText variant="label" numberOfLines={2} style={styles.title}>
        {comic.title}
      </YomuText>
      <YomuText variant="caption" style={{ color: colors.persimmon }}>
        {comic.publisher}
        {comic.year ? ` · ${comic.year}` : ''}
      </YomuText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 6,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
  },
  coverShadow: {
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 7 },
    elevation: 4,
  },
  title: { marginTop: 3, minHeight: 36 },
});
