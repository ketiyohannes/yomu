import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type ViewToken,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { LibraryItem, StreamingSession } from '@/domain/models';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { archiveService } from '@/services/archives/NativeArchiveService';
import { remoteCbzService } from '@/services/archives/RemoteCbzService';
import { reconcileDownloads } from '@/services/downloads/reconcileDownloads';
import { fonts, useYomuTheme, type Colors } from '@/theme/theme';
import { StatusBar } from 'expo-status-bar';
import { SegmentedProgress } from '@/components/SegmentedProgress';
import { pageAtProgress } from '@/theme/layout';
import { YomuText } from '@/components/YomuText';
import { PasswordPrompt } from '@/components/PasswordPrompt';
import { useAppStore, type ReaderMode } from '@/state/appStore';

type PageValue = string | null;

export default function ReaderScreen() {
  const { colors } = useYomuTheme();
  const readerMode = useAppStore((state) => state.readerMode);
  const setReaderMode = useAppStore((state) => state.setReaderMode);
  const styles = readerStyles(colors);
  const { id, stream } = useLocalSearchParams<{
    id: string;
    stream?: string;
  }>();
  const streaming = stream === '1';
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<PageValue>>(null);
  const requestedPages = useRef(new Set<number>());
  const currentPageRef = useRef(0);
  const handingOff = useRef(false);
  const [item, setItem] = useState<LibraryItem>();
  const [session, setSession] = useState<StreamingSession>();
  const [pages, setPages] = useState<PageValue[]>([]);
  const [pageErrors, setPageErrors] = useState<Record<number, string>>({});
  const [current, setCurrent] = useState(0);
  const [controls, setControls] = useState(false);
  const [error, setError] = useState<string>();
  const [passwordPrompt, setPasswordPrompt] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordRetry, setPasswordRetry] = useState<LibraryItem>();
  const [jumping, setJumping] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [jumpValue, setJumpValue] = useState('');
  const vertical = readerMode === 'vertical';
  const savePageRef = useRef<(page: number) => void>(() => undefined);
  const initialVerticalScroll = useRef(false);

  useEffect(() => {
    initialVerticalScroll.current = false;
  }, [id, readerMode]);

  const ensureRemotePage = useCallback(
    async (remote: StreamingSession, pageIndex: number) => {
      if (
        pageIndex < 0 ||
        pageIndex >= remote.pageCount ||
        requestedPages.current.has(pageIndex)
      )
        return;
      requestedPages.current.add(pageIndex);
      setPageErrors((currentErrors) => {
        const next = { ...currentErrors };
        delete next[pageIndex];
        return next;
      });
      try {
        const uri = await remoteCbzService.preparePage(
          remote.sourceUrl,
          remote.id,
          pageIndex,
          remote.wifiOnly,
        );
        setPages((currentPages) => {
          if (currentPages[pageIndex] === uri) return currentPages;
          const next = [...currentPages];
          next[pageIndex] = uri;
          return next;
        });
      } catch (caught) {
        requestedPages.current.delete(pageIndex);
        setPageErrors((currentErrors) => ({
          ...currentErrors,
          [pageIndex]:
            caught instanceof Error
              ? caught.message
              : 'This page could not be fetched.',
        }));
      }
    },
    [],
  );

  const prefetch = useCallback(
    (remote: StreamingSession, pageIndex: number) => {
      void ensureRemotePage(remote, pageIndex);
      void ensureRemotePage(remote, pageIndex + 1);
      void ensureRemotePage(remote, pageIndex + 2);
      if (pageIndex > 0) void ensureRemotePage(remote, pageIndex - 1);
    },
    [ensureRemotePage],
  );

  const prepareLocal = useCallback(
    async (libraryItem: LibraryItem, password?: string) => {
      setError(undefined);
      setPasswordBusy(Boolean(password));
      try {
        const prepared = await archiveService.prepare(
          libraryItem.archiveUri,
          libraryItem.id,
          password,
        );
        setPages(prepared);
        await libraryRepository.updateProgress(
          libraryItem.id,
          libraryItem.currentPage,
          prepared.length,
        );
        setPasswordPrompt(false);
        setPasswordRetry(undefined);
      } catch (caught) {
        const message =
          caught instanceof Error
            ? caught.message
            : 'The archive could not be opened.';
        if (/password|encrypted/i.test(message)) {
          setPasswordRetry(libraryItem);
          setPasswordPrompt(true);
        } else {
          setError(message);
        }
      } finally {
        setPasswordBusy(false);
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    requestedPages.current.clear();
    setItem(undefined);
    setSession(undefined);
    setPages([]);
    setError(undefined);
    handingOff.current = false;
    if (streaming) {
      void libraryRepository
        .getStreamingSession(id)
        .then(async (remote) => {
          if (!remote || !active) {
            if (active)
              setError(
                'This read-while-downloading session is no longer available.',
              );
            return;
          }
          const linkedJob = remote.downloadJobId
            ? (await libraryRepository.listDownloads()).find(
                (job) => job.id === remote.downloadJobId,
              )
            : undefined;
          const local = linkedJob
            ? (await libraryRepository.listItems()).find(
                (entry) => entry.archiveUri === linkedJob.destinationUri,
              )
            : undefined;
          if (local) {
            await libraryRepository.updateProgress(
              local.id,
              Math.min(remote.currentPage, Math.max(0, local.pageCount - 1)),
              local.pageCount,
            );
            if (active)
              router.replace({
                pathname: '/reader/[id]',
                params: { id: local.id },
              });
            return;
          }
          if (!active) return;
          setSession(remote);
          currentPageRef.current = remote.currentPage;
          setCurrent(
            Math.max(0, Math.min(remote.currentPage, remote.pageCount - 1)),
          );
          setPages(Array<PageValue>(remote.pageCount).fill(null));
          prefetch(remote, remote.currentPage);
        })
        .catch(
          (caught) =>
            active &&
            setError(
              caught instanceof Error
                ? caught.message
                : 'The remote comic could not be opened.',
            ),
        );
    } else {
      void libraryRepository.getItem(id).then(async (libraryItem) => {
        if (!libraryItem || !active) {
          if (active) setError('This comic is no longer in your library.');
          return;
        }
        setItem(libraryItem);
        currentPageRef.current = libraryItem.currentPage;
        setCurrent(Math.max(0, libraryItem.currentPage));
        await prepareLocal(libraryItem);
      });
    }
    return () => {
      active = false;
    };
  }, [id, prefetch, prepareLocal, streaming]);

  useEffect(() => {
    if (!streaming || !session?.downloadJobId) return;
    let active = true;
    const handoff = async () => {
      if (handingOff.current) return;
      handingOff.current = true;
      try {
        const result = await reconcileDownloads();
        if (
          !active ||
          result.jobs.find((job) => job.id === session.downloadJobId)?.state !==
            'completed'
        )
          return;
        const job = result.jobs.find(
          (entry) => entry.id === session.downloadJobId,
        )!;
        const local = (await libraryRepository.listItems()).find(
          (entry) => entry.archiveUri === job.destinationUri,
        );
        if (!local || !active) return;
        const localPages = await archiveService.prepare(
          local.archiveUri,
          local.id,
        );
        if (!active) return;
        const page = Math.min(
          currentPageRef.current,
          Math.max(0, localPages.length - 1),
        );
        await libraryRepository.updateProgress(
          local.id,
          page,
          localPages.length,
        );
        setPages(localPages);
        setCurrent(page);
        currentPageRef.current = page;
        setItem({ ...local, currentPage: page, pageCount: localPages.length });
        setSession(undefined);
        setPageErrors({});
      } catch {
        // Keep the stream available while Android or archive preparation catches up.
      } finally {
        handingOff.current = false;
      }
    };
    void handoff();
    const timer = setInterval(() => void handoff(), 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [session, streaming]);

  const savePage = useCallback(
    (page: number) => {
      setCurrent(page);
      currentPageRef.current = page;
      if (session) {
        void libraryRepository.updateStreamingProgress(session.id, page);
        prefetch(session, page);
      } else if (item && pages.length) {
        void libraryRepository.updateProgress(item.id, page, pages.length);
      }
    },
    [item, pages.length, prefetch, session],
  );
  savePageRef.current = savePage;

  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) =>
    savePage(
      vertical
        ? Math.max(0, currentPageRef.current)
        : Math.round(event.nativeEvent.contentOffset.x / width),
    );
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<ViewToken<PageValue>> }) => {
      const first = viewableItems
        .filter((entry) => entry.isViewable && entry.index !== null)
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))[0];
      if (first?.index !== null && first?.index !== undefined)
        savePageRef.current(first.index);
    },
  ).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 55 }).current;
  const jump = () => {
    const target = Math.max(
      0,
      Math.min(pages.length - 1, Number(jumpValue) - 1),
    );
    if (Number.isFinite(target)) {
      listRef.current?.scrollToIndex({ index: target, animated: false });
      savePage(target);
    }
    setJumping(false);
  };

  const documentReady = Boolean(item || session);
  if (!documentReady && !error)
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.progress} />
        <YomuText style={{ color: colors.ink }}>
          {streaming ? 'Opening the remote archive…' : 'Preparing pages…'}
        </YomuText>
        <YomuText variant="caption" style={{ color: colors.secondaryInk }}>
          {streaming
            ? 'Only the pages you need are fetched.'
            : 'The original archive stays untouched.'}
        </YomuText>
      </View>
    );
  if (error)
    return (
      <View style={styles.loading}>
        <Ionicons name="warning-outline" size={32} color={colors.persimmon} />
        <YomuText
          variant="title"
          style={{ color: colors.ink, textAlign: 'center' }}
        >
          This comic couldn’t be opened
        </YomuText>
        <YomuText style={{ color: colors.secondaryInk, textAlign: 'center' }}>
          {error}
        </YomuText>
        <Pressable onPress={() => router.back()} style={styles.readerButton}>
          <YomuText variant="label" style={{ color: colors.onAccent }}>
            Go back
          </YomuText>
        </Pressable>
      </View>
    );

  const title = item?.displayTitle ?? session?.title ?? 'Comic';
  const subtitle = session
    ? 'Downloading for offline reading'
    : (item?.issueLabel ?? 'Comic archive');
  const initialPage = Math.max(
    0,
    Math.min(current, Math.max(0, pages.length - 1)),
  );

  return (
    <View style={styles.reader}>
      <StatusBar hidden />
      <FlatList
        ref={listRef}
        key={readerMode}
        data={pages}
        horizontal={!vertical}
        pagingEnabled={!vertical}
        showsHorizontalScrollIndicator={!vertical}
        showsVerticalScrollIndicator={false}
        keyExtractor={(_, index) => String(index)}
        initialScrollIndex={vertical ? undefined : initialPage}
        getItemLayout={
          vertical
            ? undefined
            : (_, index) => ({
                length: width,
                offset: width * index,
                index,
              })
        }
        windowSize={3}
        maxToRenderPerBatch={3}
        initialNumToRender={2}
        onMomentumScrollEnd={vertical ? undefined : onScrollEnd}
        onViewableItemsChanged={vertical ? onViewableItemsChanged : undefined}
        viewabilityConfig={vertical ? viewabilityConfig : undefined}
        onContentSizeChange={() => {
          if (vertical && pages.length > 0 && !initialVerticalScroll.current) {
            initialVerticalScroll.current = true;
            if (initialPage <= 0) return;
            requestAnimationFrame(() => {
              listRef.current?.scrollToIndex({
                index: initialPage,
                animated: false,
              });
            });
          }
        }}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          if (!vertical) return;
          listRef.current?.scrollToOffset({
            offset: Math.max(0, averageItemLength * index),
            animated: false,
          });
          setTimeout(() => {
            listRef.current?.scrollToIndex({ index, animated: false });
          }, 80);
        }}
        contentContainerStyle={vertical ? { padding: 0 } : undefined}
        renderItem={({ item: uri, index }) => (
          <ComicPage
            uri={uri ?? undefined}
            error={pageErrors[index]}
            width={width}
            height={height}
            vertical={vertical}
            onRetry={
              session ? () => void ensureRemotePage(session, index) : undefined
            }
            onToggle={() => setControls((visible) => !visible)}
          />
        )}
      />
      {controls ? (
        <>
          <View style={[styles.topControls, { paddingTop: insets.top + 8 }]}>
            <Pressable
              accessibilityLabel="Close reader"
              onPress={() => router.back()}
              style={styles.circle}
            >
              <Ionicons name="close" size={22} color={colors.ink} />
            </Pressable>
            <View style={styles.titleCopy}>
              <YomuText
                variant="label"
                numberOfLines={1}
                style={{ color: colors.ink }}
              >
                {title}
              </YomuText>
              <View style={styles.subtitleRow}>
                {session ? (
                  <ActivityIndicator size="small" color={colors.progress} />
                ) : null}
                <YomuText
                  variant="caption"
                  style={{ color: colors.secondaryInk }}
                >
                  {subtitle}
                </YomuText>
              </View>
            </View>
            <Pressable
              accessibilityLabel="Reader options"
              onPress={() => setOptionsOpen(true)}
              style={styles.circle}
            >
              <Ionicons
                name="ellipsis-horizontal"
                size={21}
                color={colors.ink}
              />
            </Pressable>
          </View>
          <View
            style={[
              styles.bottomControls,
              { paddingBottom: insets.bottom + 10 },
            ]}
          >
            <View style={styles.pageInfo}>
              <YomuText variant="label" style={{ color: colors.ink }}>
                {current + 1}
              </YomuText>
              <YomuText
                variant="caption"
                style={{ color: colors.secondaryInk }}
              >
                {' '}
                / {pages.length}
              </YomuText>
            </View>
            <View style={{ flex: 1 }}>
              <SegmentedProgress
                progress={pages.length > 1 ? current / (pages.length - 1) : 1}
                label="Reading position"
                valueText={`Page ${current + 1} of ${pages.length}`}
                step={1 / Math.max(1, pages.length - 1)}
                onSeek={
                  pages.length
                    ? (value) => {
                        const target = pageAtProgress(value, pages.length);
                        listRef.current?.scrollToIndex({
                          index: target,
                          animated: false,
                        });
                        savePage(target);
                      }
                    : undefined
                }
              />
            </View>
            <Pressable
              accessibilityLabel="Jump to page"
              style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}
              onPress={() => {
                setJumpValue(String(current + 1));
                setJumping(true);
              }}
            >
              <YomuText variant="caption" style={{ color: colors.ink }}>
                Jump
              </YomuText>
            </Pressable>
          </View>
        </>
      ) : null}
      <Modal
        visible={optionsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOptionsOpen(false)}
      >
        <Pressable
          style={styles.modalScrim}
          onPress={() => setOptionsOpen(false)}
        />
        <View style={[styles.jumpCard, { marginTop: height * 0.27 }]}>
          <View style={styles.optionsHeading}>
            <YomuText
              variant="title"
              style={{ color: colors.ink, fontSize: 20 }}
            >
              Reader options
            </YomuText>
            <Pressable
              accessibilityLabel="Close reader options"
              onPress={() => setOptionsOpen(false)}
              style={styles.smallClose}
            >
              <Ionicons name="close" size={19} color={colors.ink} />
            </Pressable>
          </View>
          <YomuText variant="caption" muted>
            Choose how pages are arranged for every comic.
          </YomuText>
          <View style={styles.optionModes}>
            {(['horizontal', 'vertical'] as ReaderMode[]).map((mode) => {
              const active = mode === readerMode;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  onPress={() => void setReaderMode(mode)}
                  style={[
                    styles.optionMode,
                    {
                      backgroundColor: active
                        ? colors.mossSoft
                        : colors.elevated,
                      borderColor: active ? colors.moss : colors.line,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      mode === 'vertical'
                        ? 'swap-vertical-outline'
                        : 'swap-horizontal-outline'
                    }
                    size={20}
                    color={active ? colors.moss : colors.secondaryInk}
                  />
                  <YomuText variant="label">
                    {mode === 'vertical' ? 'Vertical' : 'Page by page'}
                  </YomuText>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            onPress={() => {
              setOptionsOpen(false);
              setJumpValue(String(current + 1));
              setJumping(true);
            }}
            style={styles.readerButton}
          >
            <YomuText variant="label" style={{ color: colors.onAccent }}>
              Jump to page
            </YomuText>
          </Pressable>
        </View>
      </Modal>
      <Modal
        visible={jumping}
        transparent
        animationType="fade"
        onRequestClose={() => setJumping(false)}
      >
        <Pressable
          style={styles.modalScrim}
          onPress={() => setJumping(false)}
        />
        <View style={[styles.jumpCard, { marginTop: height * 0.34 }]}>
          <YomuText variant="title" style={{ color: colors.ink, fontSize: 20 }}>
            Jump to page
          </YomuText>
          <View style={styles.jumpRow}>
            <TextInput
              autoFocus
              value={jumpValue}
              onChangeText={setJumpValue}
              onSubmitEditing={jump}
              keyboardType="number-pad"
              placeholder="Page"
              placeholderTextColor={colors.faintInk}
              style={styles.jumpInput}
            />
            <YomuText muted style={{ color: colors.secondaryInk }}>
              of {pages.length}
            </YomuText>
          </View>
          <Pressable onPress={jump} style={styles.readerButton}>
            <YomuText variant="label" style={{ color: colors.onAccent }}>
              Go to page
            </YomuText>
          </Pressable>
        </View>
      </Modal>
      <PasswordPrompt
        visible={passwordPrompt}
        busy={passwordBusy}
        onCancel={() => setPasswordPrompt(false)}
        onSubmit={(password) => {
          if (passwordRetry) void prepareLocal(passwordRetry, password);
        }}
      />
    </View>
  );
}

function ComicPage({
  uri,
  error,
  width,
  height,
  vertical,
  onRetry,
  onToggle,
}: {
  uri?: string;
  error?: string;
  width: number;
  height: number;
  vertical: boolean;
  onRetry?: () => void;
  onToggle: () => void;
}) {
  const { colors } = useYomuTheme();
  const styles = readerStyles(colors);
  const [aspectRatio, setAspectRatio] = useState(width / Math.max(1, height));
  const scale = useSharedValue(1);
  const pinchStart = useSharedValue(1);
  const pinch = Gesture.Pinch()
    .onStart(() => {
      pinchStart.value = scale.value;
    })
    .onUpdate((event) => {
      scale.value = Math.max(1, Math.min(4, pinchStart.value * event.scale));
    })
    .onEnd(() => {
      if (scale.value < 1.05) scale.value = withTiming(1);
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(260)
    .onEnd(() => {
      scale.value = withTiming(scale.value > 1.2 ? 1 : 2.3);
    });
  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .onEnd(() => runOnJS(onToggle)());
  const gesture = Gesture.Simultaneous(
    pinch,
    Gesture.Exclusive(doubleTap, singleTap),
  );
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[
          styles.page,
          vertical
            ? { width, height: width / Math.max(0.1, aspectRatio) }
            : { width, height },
          animated,
        ]}
      >
        {uri ? (
          <Image
            source={{ uri }}
            contentFit="contain"
            style={
              vertical
                ? { width, height: width / Math.max(0.1, aspectRatio) }
                : { width, height }
            }
            onLoad={(event) => {
              if (event.source.width > 0 && event.source.height > 0)
                setAspectRatio(event.source.width / event.source.height);
            }}
            recyclingKey={uri}
          />
        ) : error ? (
          <View style={styles.pageMessage}>
            <Ionicons
              name="cloud-offline-outline"
              size={30}
              color={colors.persimmon}
            />
            <YomuText style={{ color: colors.ink, textAlign: 'center' }}>
              {error}
            </YomuText>
            {onRetry ? (
              <Pressable onPress={onRetry} style={styles.retry}>
                <YomuText variant="label" style={{ color: colors.ink }}>
                  Retry page
                </YomuText>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.pageMessage}>
            <ActivityIndicator color={colors.progress} />
            <YomuText variant="caption" style={{ color: colors.secondaryInk }}>
              Fetching page…
            </YomuText>
          </View>
        )}
      </Animated.View>
    </GestureDetector>
  );
}

const readerStyles = (colors: Colors) =>
  StyleSheet.create({
    reader: { flex: 1, backgroundColor: colors.reader },
    loading: {
      flex: 1,
      backgroundColor: colors.reader,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      gap: 13,
    },
    page: {
      alignItems: 'center',
      justifyContent: 'center',
      margin: 0,
      padding: 0,
    },
    pageMessage: {
      maxWidth: 300,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 13,
      padding: 28,
    },
    retry: {
      minHeight: 42,
      borderRadius: 4,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    topControls: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      minHeight: 64,
      backgroundColor: colors.background,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingBottom: 10,
      gap: 12,
    },
    circle: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.tool,
      alignItems: 'center',
      justifyContent: 'center',
    },
    titleCopy: { flex: 1, gap: 2 },
    subtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    bottomControls: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      minHeight: 68,
      backgroundColor: colors.background,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingTop: 12,
      gap: 12,
    },
    pageInfo: { flexDirection: 'row', alignItems: 'baseline', minWidth: 52 },
    scrub: {
      height: 3,
      flex: 1,
      borderRadius: 2,
      backgroundColor: colors.progressTrack,
      overflow: 'hidden',
    },
    scrubFill: { height: 3, backgroundColor: colors.progress },
    modalScrim: {
      position: 'absolute',
      inset: 0,
      backgroundColor: 'rgba(0,0,0,.62)',
    },
    jumpCard: {
      marginHorizontal: 28,
      borderRadius: 8,
      backgroundColor: colors.elevated,
      padding: 22,
      gap: 17,
    },
    jumpRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    optionsHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    smallClose: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.tool,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionModes: { flexDirection: 'row', gap: 9 },
    optionMode: {
      flex: 1,
      minHeight: 58,
      borderWidth: 1,
      borderRadius: 4,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    jumpInput: {
      flex: 1,
      height: 52,
      borderRadius: 4,
      borderWidth: 1,
      borderColor: colors.line,
      color: colors.ink,
      fontFamily: fonts.regular,
      fontSize: 17,
      paddingHorizontal: 14,
    },
    readerButton: {
      minHeight: 45,
      borderRadius: 4,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 18,
    },
  });
