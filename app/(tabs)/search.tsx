import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ComicSummary, SourceSeries } from '@/domain/models';
import { getComicsSource } from '@/services/getComics/GetComicsSource';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { useAppStore } from '@/state/appStore';
import { useYomuTheme, fonts } from '@/theme/theme';
import { YomuText } from '@/components/YomuText';
import { ComicCard } from '@/components/ComicCard';
import { Cover } from '@/components/Cover';
import { EmptyState } from '@/components/EmptyState';

const FILTERS = ['All', 'Marvel', 'DC', 'Image'] as const;
type ResultMode = 'series' | 'issues';
type SearchResult =
  | { kind: 'series'; series: SourceSeries }
  | { kind: 'issue'; comic: ComicSummary };

export default function SearchScreen() {
  const { colors } = useYomuTheme();
  const { width } = useWindowDimensions();
  const refreshLibrary = useAppStore((state) => state.refreshLibrary);
  const columns = width >= 760 ? 4 : width >= 520 ? 3 : 2;
  const gutter = 18;
  const cardWidth = Math.floor((width - 40 - gutter * (columns - 1)) / columns);
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [mode, setMode] = useState<ResultMode>('series');
  const [items, setItems] = useState<ComicSummary[]>([]);
  const [groups, setGroups] = useState<SourceSeries[]>([]);
  const [ungrouped, setUngrouped] = useState<ComicSummary[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [grouping, setGrouping] = useState(false);
  const [discoveringSeriesId, setDiscoveringSeriesId] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string>();

  const identifyRuns = useCallback(async (searchItems: ComicSummary[]) => {
    setGrouping(true);
    try {
      const result = await getComicsSource.groupIssues(searchItems);
      const saved = await Promise.all(
        result.groups.map((candidate) =>
          libraryRepository.saveSourceSeries(candidate),
        ),
      );
      setGroups(saved);
      setUngrouped(result.ungrouped);
    } finally {
      setGrouping(false);
    }
  }, []);

  useEffect(() => {
    void getComicsSource
      .browse(1)
      .then((result) => {
        setItems(result.items);
        setPage(result.page);
        setHasNext(result.hasNextPage);
      })
      .catch((caught) =>
        setError(
          caught instanceof Error
            ? caught.message
            : 'GetComics could not be reached.',
        ),
      )
      .finally(() => setLoading(false));
  }, []);

  const load = useCallback(
    async (nextPage = 1, append = false, requestedQuery = activeQuery) => {
      if (!append) setLoading(true);
      setError(undefined);
      try {
        const result = requestedQuery
          ? await getComicsSource.search(requestedQuery, nextPage)
          : await getComicsSource.browse(
              nextPage,
              filter === 'All' ? undefined : filter,
            );
        const merged = append
          ? [
              ...items,
              ...result.items.filter(
                (item) => !items.some((old) => old.id === item.id),
              ),
            ]
          : result.items;
        setItems(merged);
        setPage(result.page);
        setHasNext(result.hasNextPage);
        if (requestedQuery) await identifyRuns(merged);
        else {
          setGroups([]);
          setUngrouped([]);
        }
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught.message
            : 'GetComics could not be reached.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeQuery, filter, identifyRuns, items],
  );

  const submitSearch = () => {
    const next = query.trim();
    setActiveQuery(next);
    setMode('series');
    void load(1, false, next);
  };

  const clearSearch = () => {
    setQuery('');
    setActiveQuery('');
    setMode('series');
    void load(1, false, '');
  };

  const selectFilter = (next: (typeof FILTERS)[number]) => {
    setFilter(next);
    setQuery('');
    setActiveQuery('');
    setGroups([]);
    setUngrouped([]);
    setError(undefined);
    setLoading(true);
    void (async () => {
      try {
        const result = await getComicsSource.browse(
          1,
          next === 'All' ? undefined : next,
        );
        setItems(result.items);
        setPage(result.page);
        setHasNext(result.hasNextPage);
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught.message
            : 'GetComics could not be reached.',
        );
      } finally {
        setLoading(false);
      }
    })();
  };

  const openIssue = (comic: ComicSummary) =>
    router.push({
      pathname: '/comic/[id]',
      params: { id: comic.id, url: comic.sourceUrl },
    });
  const openSeries = (series: SourceSeries) =>
    router.push({ pathname: '/source-series/[id]', params: { id: series.id } });
  const toggleBookmark = async (series: SourceSeries) => {
    const updated = await libraryRepository.setSourceSeriesBookmarked(
      series.id,
      !series.bookmarkedAt,
    );
    setGroups((current) =>
      current.map((entry) => (entry.id === updated.id ? updated : entry)),
    );
    refreshLibrary();
    if (updated.bookmarkedAt) {
      setDiscoveringSeriesId(updated.id);
      try {
        const discovered = await getComicsSource.discoverSeries(
          updated.sourceKey,
          updated.name,
        );
        if (discovered) {
          const saved = await libraryRepository.saveSourceSeries(discovered);
          setGroups((current) =>
            current.map((entry) => (entry.id === saved.id ? saved : entry)),
          );
          refreshLibrary();
        }
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught.message
            : 'The bookmark was saved, but matching issues could not be loaded yet.',
        );
      } finally {
        setDiscoveringSeriesId(undefined);
      }
    }
  };

  const results = useMemo<SearchResult[]>(() => {
    if (!activeQuery || mode === 'issues')
      return items.map((comic) => ({ kind: 'issue', comic }));
    return [
      ...groups.map((series) => ({ kind: 'series' as const, series })),
      ...ungrouped.map((comic) => ({ kind: 'issue' as const, comic })),
    ];
  }, [activeQuery, groups, items, mode, ungrouped]);

  const header = (
    <View style={styles.header}>
      <View style={styles.intro}>
        <YomuText variant="hero">Discover</YomuText>
      </View>
      {!activeQuery ? (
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
                onPress={() => selectFilter(item)}
                style={[
                  styles.filter,
                  {
                    backgroundColor: active ? colors.mossSoft : 'transparent',
                    borderColor: active ? colors.mossSoft : colors.line,
                  },
                ]}
              >
                <YomuText
                  variant="label"
                  style={{ color: active ? colors.moss : colors.secondaryInk }}
                >
                  {item}
                </YomuText>
              </Pressable>
            );
          }}
        />
      ) : (
        <View style={[styles.segmented, { backgroundColor: colors.surface }]}>
          {(['series', 'issues'] as ResultMode[]).map((entry) => (
            <Pressable
              key={entry}
              onPress={() => setMode(entry)}
              style={[
                styles.segment,
                mode === entry && { backgroundColor: colors.elevated },
              ]}
            >
              <YomuText
                variant="label"
                style={{
                  color: mode === entry ? colors.ink : colors.secondaryInk,
                }}
              >
                {entry === 'series' ? 'Series' : 'Issues'}
              </YomuText>
            </Pressable>
          ))}
        </View>
      )}
      <View style={styles.sectionRow}>
        <View style={{ flex: 1 }}>
          <YomuText variant="title" style={{ fontSize: 21 }}>
            {activeQuery
              ? `Results for “${activeQuery}”`
              : filter === 'All'
                ? 'New arrivals'
                : filter}
          </YomuText>
          {grouping ? (
            <ActivityIndicator
              size="small"
              color={colors.moss}
              style={{ alignSelf: 'flex-start', marginTop: 6 }}
            />
          ) : null}
        </View>
        {results.length ? (
          <YomuText variant="caption" muted>
            {results.length} shown
          </YomuText>
        ) : null}
      </View>
    </View>
  );

  const searchBar = (
    <View style={[styles.pinnedSearch, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.search,
          { backgroundColor: colors.elevated, borderColor: colors.line },
        ]}
      >
        <Ionicons name="search-outline" size={19} color={colors.moss} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={submitSearch}
          returnKeyType="search"
          placeholder="Batman, Spider-Man, Saga…"
          placeholderTextColor={colors.faintInk}
          style={[
            styles.input,
            { color: colors.ink, fontFamily: fonts.regular },
          ]}
        />
        {query ? (
          <Pressable accessibilityLabel="Clear search" onPress={clearSearch}>
            <Ionicons name="close-circle" size={19} color={colors.faintInk} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {searchBar}
      {loading && !items.length ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.moss} />
          <YomuText muted>Opening the catalog…</YomuText>
        </View>
      ) : (
        <FlatList
          key={`${columns}-${mode}-${activeQuery ? 'search' : 'browse'}`}
          data={results}
          numColumns={columns}
          keyExtractor={(item) =>
            item.kind === 'series'
              ? `series-${item.series.id}`
              : `issue-${item.comic.id}`
          }
          style={styles.results}
          contentContainerStyle={styles.content}
          columnWrapperStyle={columns > 1 ? { gap: gutter } : undefined}
          ItemSeparatorComponent={() => <View style={{ height: 28 }} />}
          ListHeaderComponent={header}
          ListEmptyComponent={
            !grouping ? (
              <EmptyState
                icon="search-outline"
                title={error ? 'The shelf is out of reach' : 'Nothing found'}
                message={error ?? 'Try a broader title or another publisher.'}
              />
            ) : null
          }
          ListFooterComponent={
            hasNext ? (
              <Pressable
                onPress={() => void load(page + 1, true)}
                style={[styles.more, { borderColor: colors.line }]}
              >
                <YomuText variant="label">Load more</YomuText>
                <Ionicons name="arrow-down" size={17} color={colors.ink} />
              </Pressable>
            ) : (
              <View style={{ height: 24 }} />
            )
          }
          renderItem={({ item }) =>
            item.kind === 'series' ? (
              <SourceSeriesCard
                series={item.series}
                width={cardWidth}
                discovering={discoveringSeriesId === item.series.id}
                onOpen={() => openSeries(item.series)}
                onBookmark={() => void toggleBookmark(item.series)}
              />
            ) : (
              <ComicCard
                comic={item.comic}
                width={cardWidth}
                onPress={() => openIssue(item.comic)}
              />
            )
          }
          refreshControl={
            <RefreshControl
              tintColor={colors.moss}
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load(1, false);
              }}
            />
          }
        />
      )}
    </View>
  );
}

function SourceSeriesCard({
  series,
  width,
  discovering,
  onOpen,
  onBookmark,
}: {
  series: SourceSeries;
  width: number;
  discovering: boolean;
  onOpen: () => void;
  onBookmark: () => void;
}) {
  const { colors } = useYomuTheme();
  return (
    <View style={{ width }}>
      <Pressable
        disabled={discovering}
        onPress={onOpen}
        style={({ pressed }) => [
          styles.seriesCard,
          {
            opacity: pressed ? 0.75 : 1,
            backgroundColor: colors.elevated,
            borderColor: colors.line,
          },
        ]}
      >
        <View style={[styles.coverShadow, { shadowColor: colors.shadow }]}>
          <Cover uri={series.coverUrl} width={width - 16} radius={9} />
        </View>
        <View style={styles.seriesTitle}>
          <YomuText variant="label" numberOfLines={2} style={{ flex: 1 }}>
            {series.name}
          </YomuText>
          <Pressable
            disabled={discovering}
            accessibilityLabel={
              series.bookmarkedAt ? 'Remove series bookmark' : 'Bookmark series'
            }
            hitSlop={10}
            onPress={onBookmark}
          >
            {discovering ? (
              <ActivityIndicator size="small" color={colors.moss} />
            ) : (
              <Ionicons
                name={series.bookmarkedAt ? 'bookmark' : 'bookmark-outline'}
                size={20}
                color={series.bookmarkedAt ? colors.persimmon : colors.moss}
              />
            )}
          </Pressable>
        </View>
        <YomuText variant="caption" muted>
          {series.issueCount} {series.issueCount === 1 ? 'issue' : 'issues'}
        </YomuText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  results: { flex: 1 },
  pinnedSearch: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    zIndex: 2,
  },
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  header: { paddingTop: 14, paddingBottom: 24, gap: 16 },
  intro: { gap: 8, maxWidth: 520 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  input: { flex: 1, fontSize: 15, height: 50 },
  filters: { gap: 9 },
  filter: {
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  segmented: {
    borderRadius: 15,
    padding: 4,
    flexDirection: 'row',
    maxWidth: 280,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 6,
    gap: 12,
  },
  identifying: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 6,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  more: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 99,
    paddingVertical: 12,
    paddingHorizontal: 18,
    marginTop: 32,
  },
  seriesCard: {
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
  seriesTitle: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 3,
  },
});
