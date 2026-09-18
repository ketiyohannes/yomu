import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ComicSummary } from '@/domain/models';
import { getComicsSource } from '@/services/getComics/GetComicsSource';
import { useYomuTheme, fonts } from '@/theme/theme';
import { YomuText } from '@/components/YomuText';
import { ComicCard } from '@/components/ComicCard';
import { EmptyState } from '@/components/EmptyState';

const FILTERS = ['All', 'Marvel', 'DC', 'Image'] as const;

export default function DiscoverScreen() {
  const { colors } = useYomuTheme();
  const { width } = useWindowDimensions();
  const columns = width >= 760 ? 4 : width >= 520 ? 3 : 2;
  const gutter = 18;
  const cardWidth = Math.floor((width - 40 - gutter * (columns - 1)) / columns);
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [items, setItems] = useState<ComicSummary[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string>();

  const load = useCallback(async (nextPage = 1, append = false) => {
    if (!append) setLoading(true);
    setError(undefined);
    try {
      const result = activeQuery
        ? await getComicsSource.search(activeQuery, nextPage)
        : await getComicsSource.browse(nextPage, filter === 'All' ? undefined : filter);
      setItems((current) => append ? [...current, ...result.items.filter((item) => !current.some((old) => old.id === item.id))] : result.items);
      setPage(result.page);
      setHasNext(result.hasNextPage);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'GetComics could not be reached.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeQuery, filter]);

  useEffect(() => { void load(); }, [load]);
  const open = (comic: ComicSummary) => router.push({ pathname: '/comic/[id]', params: { id: comic.id, url: comic.sourceUrl } });
  const submitSearch = () => setActiveQuery(query.trim());

  const header = useMemo(() => (
    <View style={styles.header}>
      <View style={styles.intro}>
        <YomuText variant="caption" style={{ color: colors.persimmon, letterSpacing: 2 }}>THE QUIET SHELF</YomuText>
        <YomuText variant="hero">Find your next world.</YomuText>
        <YomuText muted>Search GetComics, keep what you love, and read without noise.</YomuText>
      </View>
      <View style={[styles.search, { backgroundColor: colors.elevated, borderColor: colors.line }]}>
        <Ionicons name="search-outline" size={19} color={colors.moss} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={submitSearch}
          returnKeyType="search"
          placeholder="Title, character, creator…"
          placeholderTextColor={colors.faintInk}
          style={[styles.input, { color: colors.ink, fontFamily: fonts.regular }]}
        />
        {query ? <Pressable onPress={() => { setQuery(''); setActiveQuery(''); }}><Ionicons name="close-circle" size={19} color={colors.faintInk} /></Pressable> : null}
      </View>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={FILTERS}
        keyExtractor={(item) => item}
        contentContainerStyle={styles.filters}
        renderItem={({ item }) => {
          const active = item === filter;
          return (
            <Pressable
              onPress={() => { setFilter(item); setActiveQuery(''); }}
              style={[styles.filter, { backgroundColor: active ? colors.mossSoft : 'transparent', borderColor: active ? colors.mossSoft : colors.line }]}
            >
              <YomuText variant="label" style={{ color: active ? colors.moss : colors.secondaryInk }}>{item}</YomuText>
            </Pressable>
          );
        }}
      />
      <View style={styles.sectionRow}>
        <YomuText variant="title" style={{ fontSize: 21 }}>{activeQuery ? `Results for “${activeQuery}”` : filter === 'All' ? 'New arrivals' : `${filter} shelf`}</YomuText>
        {items.length ? <YomuText variant="caption" muted>{items.length} shown</YomuText> : null}
      </View>
    </View>
  ), [activeQuery, colors, filter, items.length, query]);

  if (loading && !items.length) {
    return <View style={[styles.center, { backgroundColor: colors.background }]}><ActivityIndicator color={colors.moss} /><YomuText muted>Opening the catalog…</YomuText></View>;
  }

  return (
    <FlatList
      key={columns}
      data={items}
      numColumns={columns}
      keyExtractor={(item) => item.id}
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      columnWrapperStyle={columns > 1 ? { gap: gutter } : undefined}
      ItemSeparatorComponent={() => <View style={{ height: 28 }} />}
      ListHeaderComponent={header}
      ListEmptyComponent={<EmptyState icon="cloud-offline-outline" title={error ? 'The shelf is out of reach' : 'Nothing found'} message={error ?? 'Try a broader title or another publisher.'} />}
      ListFooterComponent={hasNext ? (
        <Pressable onPress={() => void load(page + 1, true)} style={[styles.more, { borderColor: colors.line }]}>
          <YomuText variant="label">Load older issues</YomuText><Ionicons name="arrow-down" size={17} color={colors.ink} />
        </Pressable>
      ) : <View style={{ height: 24 }} />}
      renderItem={({ item }) => <ComicCard comic={item} width={cardWidth} onPress={() => open(item)} />}
      refreshControl={<RefreshControl tintColor={colors.moss} refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  header: { paddingTop: 22, paddingBottom: 24, gap: 20 },
  intro: { gap: 8, maxWidth: 520 },
  search: { flexDirection: 'row', alignItems: 'center', height: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, gap: 10 },
  input: { flex: 1, fontSize: 15, height: 50 },
  filters: { gap: 9 },
  filter: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 16, paddingVertical: 9 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  more: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 99, paddingVertical: 12, paddingHorizontal: 18, marginTop: 32 },
});

