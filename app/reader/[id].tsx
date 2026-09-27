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
import { fonts } from '@/theme/theme';
import { YomuText } from '@/components/YomuText';
import { PasswordPrompt } from '@/components/PasswordPrompt';

type PageValue = string | null;

export default function ReaderScreen() {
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
  const [controls, setControls] = useState(true);
  const [error, setError] = useState<string>();
  const [passwordPrompt, setPasswordPrompt] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordRetry, setPasswordRetry] = useState<LibraryItem>();
  const [jumping, setJumping] = useState(false);
  const [jumpValue, setJumpValue] = useState('');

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

  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) =>
    savePage(Math.round(event.nativeEvent.contentOffset.x / width));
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
        <ActivityIndicator color="#AFC2AA" />
        <YomuText style={{ color: '#D7D8D1' }}>
          {streaming ? 'Opening the remote archive…' : 'Preparing pages…'}
        </YomuText>
        <YomuText variant="caption" style={{ color: '#8C9088' }}>
          {streaming
            ? 'Only the pages you need are fetched.'
            : 'The original archive stays untouched.'}
        </YomuText>
      </View>
    );
  if (error)
    return (
      <View style={styles.loading}>
        <Ionicons name="warning-outline" size={32} color="#CE8064" />
        <YomuText
          variant="title"
          style={{ color: '#ECE9E0', textAlign: 'center' }}
        >
          This comic couldn’t be opened
        </YomuText>
        <YomuText style={{ color: '#A7AAA2', textAlign: 'center' }}>
          {error}
        </YomuText>
        <Pressable onPress={() => router.back()} style={styles.readerButton}>
          <YomuText variant="label" style={{ color: '#171816' }}>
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
      <FlatList
        ref={listRef}
        data={pages}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(_, index) => String(index)}
        initialScrollIndex={initialPage}
        getItemLayout={(_, index) => ({
          length: width,
          offset: width * index,
          index,
        })}
        windowSize={3}
        maxToRenderPerBatch={3}
        initialNumToRender={2}
        onMomentumScrollEnd={onScrollEnd}
        renderItem={({ item: uri, index }) => (
          <ComicPage
            uri={uri ?? undefined}
            error={pageErrors[index]}
            width={width}
            height={height}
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
              <Ionicons name="close" size={22} color="#ECE9E0" />
            </Pressable>
            <View style={styles.titleCopy}>
              <YomuText
                variant="label"
                numberOfLines={1}
                style={{ color: '#ECE9E0' }}
              >
                {title}
              </YomuText>
              <View style={styles.subtitleRow}>
                {session ? (
                  <ActivityIndicator size="small" color="#AFC2AA" />
                ) : null}
                <YomuText variant="caption" style={{ color: '#A7AAA2' }}>
                  {subtitle}
                </YomuText>
              </View>
            </View>
            <Pressable
              accessibilityLabel="Reader options"
              onPress={() => setJumping(true)}
              style={styles.circle}
            >
              <Ionicons name="ellipsis-horizontal" size={21} color="#ECE9E0" />
            </Pressable>
          </View>
          <View
            style={[
              styles.bottomControls,
              { paddingBottom: insets.bottom + 10 },
            ]}
          >
            <View style={styles.pageInfo}>
              <YomuText variant="label" style={{ color: '#ECE9E0' }}>
                {current + 1}
              </YomuText>
              <YomuText variant="caption" style={{ color: '#A7AAA2' }}>
                {' '}
                / {pages.length}
              </YomuText>
            </View>
            <View style={styles.scrub}>
              <View
                style={[
                  styles.scrubFill,
                  {
                    width: `${pages.length ? ((current + 1) / pages.length) * 100 : 0}%`,
                  },
                ]}
              />
            </View>
            <Pressable
              onPress={() => {
                setJumpValue(String(current + 1));
                setJumping(true);
              }}
            >
              <YomuText variant="caption" style={{ color: '#D7D8D1' }}>
                Jump
              </YomuText>
            </Pressable>
          </View>
        </>
      ) : null}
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
          <YomuText variant="title" style={{ color: '#ECE9E0', fontSize: 20 }}>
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
              placeholderTextColor="#72766F"
              style={styles.jumpInput}
            />
            <YomuText muted style={{ color: '#A7AAA2' }}>
              of {pages.length}
            </YomuText>
          </View>
          <Pressable onPress={jump} style={styles.readerButton}>
            <YomuText variant="label" style={{ color: '#171816' }}>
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
  onRetry,
  onToggle,
}: {
  uri?: string;
  error?: string;
  width: number;
  height: number;
  onRetry?: () => void;
  onToggle: () => void;
}) {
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
      <Animated.View style={[styles.page, { width, height }, animated]}>
        {uri ? (
          <Image
            source={{ uri }}
            contentFit="contain"
            style={{ width, height }}
            recyclingKey={uri}
          />
        ) : error ? (
          <View style={styles.pageMessage}>
            <Ionicons name="cloud-offline-outline" size={30} color="#CE8064" />
            <YomuText style={{ color: '#D7D8D1', textAlign: 'center' }}>
              {error}
            </YomuText>
            {onRetry ? (
              <Pressable onPress={onRetry} style={styles.retry}>
                <YomuText variant="label" style={{ color: '#D7D8D1' }}>
                  Retry page
                </YomuText>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.pageMessage}>
            <ActivityIndicator color="#AFC2AA" />
            <YomuText variant="caption" style={{ color: '#8C9088' }}>
              Fetching page…
            </YomuText>
          </View>
        )}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  reader: { flex: 1, backgroundColor: '#101210' },
  loading: {
    flex: 1,
    backgroundColor: '#101210',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 13,
  },
  page: { alignItems: 'center', justifyContent: 'center' },
  pageMessage: {
    maxWidth: 300,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 13,
    padding: 28,
  },
  retry: {
    minHeight: 42,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#62685F',
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topControls: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    minHeight: 88,
    backgroundColor: 'rgba(13,15,13,.86)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 12,
  },
  circle: {
    width: 43,
    height: 43,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,.08)',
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
    minHeight: 82,
    backgroundColor: 'rgba(13,15,13,.88)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 12,
  },
  pageInfo: { flexDirection: 'row', alignItems: 'baseline', minWidth: 52 },
  scrub: {
    height: 3,
    flex: 1,
    borderRadius: 2,
    backgroundColor: '#41453F',
    overflow: 'hidden',
  },
  scrubFill: { height: 3, backgroundColor: '#AFC2AA' },
  modalScrim: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,.62)',
  },
  jumpCard: {
    marginHorizontal: 28,
    borderRadius: 22,
    backgroundColor: '#242824',
    padding: 22,
    gap: 17,
  },
  jumpRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  jumpInput: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#474C45',
    color: '#ECE9E0',
    fontFamily: fonts.regular,
    fontSize: 17,
    paddingHorizontal: 14,
  },
  readerButton: {
    minHeight: 45,
    borderRadius: 99,
    backgroundColor: '#D7DFD2',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
});
