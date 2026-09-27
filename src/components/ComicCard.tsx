import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ComicSummary } from '@/domain/models';
import { Cover } from './Cover';
import { YomuText } from './YomuText';
import { useYomuTheme } from '@/theme/theme';
import { PressableScale } from './PressableScale';

export function ComicCard({
  comic,
  width,
  onPress,
  onAddToList,
}: {
  comic: ComicSummary;
  width: number;
  onPress: () => void;
  onAddToList?: () => void;
}) {
  const { colors } = useYomuTheme();
  const coverWidth = width - 16;
  return (
    <PressableScale
      onPress={onPress}
      style={[
        styles.card,
        {
          width,
          backgroundColor: colors.elevated,
          borderColor: colors.line,
        },
      ]}
    >
      <View style={[styles.coverShadow, { shadowColor: colors.shadow }]}>
        <Cover uri={comic.coverUrl} width={coverWidth} radius={9} />
      </View>
      <View style={styles.footer}>
        <View style={styles.copy}>
          <YomuText variant="label" numberOfLines={2} style={styles.title}>
            {comic.title}
          </YomuText>
          <YomuText variant="caption" style={{ color: colors.persimmon }}>
            {comic.publisher}
            {comic.year ? ` · ${comic.year}` : ''}
          </YomuText>
        </View>
        {onAddToList ? (
          <PressableScale
            accessibilityLabel={`Add ${comic.title} to a list`}
            onPress={onAddToList}
            hitSlop={8}
            style={[styles.add, { backgroundColor: colors.mossSoft }]}
          >
            <Ionicons name="list-outline" size={17} color={colors.moss} />
          </PressableScale>
        ) : null}
      </View>
    </PressableScale>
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
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  copy: { flex: 1 },
  add: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
