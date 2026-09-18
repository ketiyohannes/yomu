import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, TextInput, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { LibraryItem } from '@/domain/models';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { archiveService } from '@/services/archives/NativeArchiveService';
import { fonts } from '@/theme/theme';
import { YomuText } from '@/components/YomuText';

export default function ReaderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<string>>(null);
  const [item, setItem] = useState<LibraryItem>();
  const [pages, setPages] = useState<string[]>([]);
  const [current, setCurrent] = useState(0);
  const [controls, setControls] = useState(true);
  const [error, setError] = useState<string>();
  const [jumping, setJumping] = useState(false);
  const [jumpValue, setJumpValue] = useState('');

  useEffect(() => {
    let active = true;
    void libraryRepository.getItem(id).then(async (libraryItem) => {
      if (!libraryItem || !active) return;
      setItem(libraryItem);
      setCurrent(Math.max(0, libraryItem.currentPage));
      try {
        const prepared = await archiveService.prepare(libraryItem.archiveUri, libraryItem.id);
        if (!active) return;
        setPages(prepared);
        await libraryRepository.updateProgress(libraryItem.id, libraryItem.currentPage, prepared.length);
        requestAnimationFrame(() => listRef.current?.scrollToIndex({ index: Math.min(libraryItem.currentPage, Math.max(0, prepared.length - 1)), animated: false }));
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'The archive could not be opened.');
      }
    });
    return () => { active = false; };
  }, [id]);

  const savePage = useCallback((page: number) => {
    setCurrent(page);
    if (item && pages.length) void libraryRepository.updateProgress(item.id, page, pages.length);
  }, [item, pages.length]);
  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => savePage(Math.round(event.nativeEvent.contentOffset.x / width));
  const jump = () => {
    const target = Math.max(0, Math.min(pages.length - 1, Number(jumpValue) - 1));
    if (Number.isFinite(target)) { listRef.current?.scrollToIndex({ index: target, animated: false }); savePage(target); }
    setJumping(false);
  };

  if (!item || (!pages.length && !error)) return <View style={styles.loading}><ActivityIndicator color="#AFC2AA" /><YomuText style={{ color: '#D7D8D1' }}>Preparing pages…</YomuText><YomuText variant="caption" style={{ color: '#8C9088' }}>The original archive stays untouched.</YomuText></View>;
  if (error) return <View style={styles.loading}><Ionicons name="warning-outline" size={32} color="#CE8064" /><YomuText variant="title" style={{ color: '#ECE9E0', textAlign: 'center' }}>This comic couldn’t be opened</YomuText><YomuText style={{ color: '#A7AAA2', textAlign: 'center' }}>{error}</YomuText><Pressable onPress={() => router.back()} style={styles.readerButton}><YomuText variant="label" style={{ color: '#171816' }}>Back to library</YomuText></Pressable></View>;

  return <View style={styles.reader}><FlatList
    ref={listRef}
    data={pages}
    horizontal
    pagingEnabled
    showsHorizontalScrollIndicator={false}
    keyExtractor={(uri) => uri}
    initialScrollIndex={Math.min(item.currentPage, pages.length - 1)}
    getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
    windowSize={3}
    maxToRenderPerBatch={3}
    initialNumToRender={2}
    onMomentumScrollEnd={onScrollEnd}
    renderItem={({ item: uri }) => <ComicPage uri={uri} width={width} height={height} onToggle={() => setControls((visible) => !visible)} />}
  />{controls ? <><View style={[styles.topControls, { paddingTop: insets.top + 8 }]}><Pressable accessibilityLabel="Close reader" onPress={() => router.back()} style={styles.circle}><Ionicons name="close" size={22} color="#ECE9E0" /></Pressable><View style={styles.titleCopy}><YomuText variant="label" numberOfLines={1} style={{ color: '#ECE9E0' }}>{item.displayTitle}</YomuText><YomuText variant="caption" style={{ color: '#A7AAA2' }}>{item.issueLabel ?? 'Comic archive'}</YomuText></View><Pressable accessibilityLabel="Reader options" onPress={() => setJumping(true)} style={styles.circle}><Ionicons name="ellipsis-horizontal" size={21} color="#ECE9E0" /></Pressable></View><View style={[styles.bottomControls, { paddingBottom: insets.bottom + 10 }]}><View style={styles.pageInfo}><YomuText variant="label" style={{ color: '#ECE9E0' }}>{current + 1}</YomuText><YomuText variant="caption" style={{ color: '#A7AAA2' }}> / {pages.length}</YomuText></View><View style={styles.scrub}><View style={[styles.scrubFill, { width: `${((current + 1) / pages.length) * 100}%` }]} /></View><Pressable onPress={() => { setJumpValue(String(current + 1)); setJumping(true); }}><YomuText variant="caption" style={{ color: '#D7D8D1' }}>Jump</YomuText></Pressable></View></> : null}<Modal visible={jumping} transparent animationType="fade" onRequestClose={() => setJumping(false)}><Pressable style={styles.modalScrim} onPress={() => setJumping(false)} /><View style={[styles.jumpCard, { marginTop: height * 0.34 }]}><YomuText variant="title" style={{ color: '#ECE9E0', fontSize: 20 }}>Jump to page</YomuText><View style={styles.jumpRow}><TextInput autoFocus value={jumpValue} onChangeText={setJumpValue} onSubmitEditing={jump} keyboardType="number-pad" placeholder="Page" placeholderTextColor="#72766F" style={styles.jumpInput} /><YomuText muted style={{ color: '#A7AAA2' }}>of {pages.length}</YomuText></View><Pressable onPress={jump} style={styles.readerButton}><YomuText variant="label" style={{ color: '#171816' }}>Go to page</YomuText></Pressable></View></Modal></View>;
}

function ComicPage({ uri, width, height, onToggle }: { uri: string; width: number; height: number; onToggle: () => void }) {
  const scale = useSharedValue(1);
  const pinchStart = useSharedValue(1);
  const pinch = Gesture.Pinch().onStart(() => { pinchStart.value = scale.value; }).onUpdate((event) => { scale.value = Math.max(1, Math.min(4, pinchStart.value * event.scale)); }).onEnd(() => { if (scale.value < 1.05) scale.value = withTiming(1); });
  const doubleTap = Gesture.Tap().numberOfTaps(2).maxDuration(260).onEnd(() => { scale.value = withTiming(scale.value > 1.2 ? 1 : 2.3); });
  const singleTap = Gesture.Tap().numberOfTaps(1).onEnd(() => runOnJS(onToggle)());
  const gesture = Gesture.Simultaneous(pinch, Gesture.Exclusive(doubleTap, singleTap));
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <GestureDetector gesture={gesture}><Animated.View style={[{ width, height, alignItems: 'center', justifyContent: 'center' }, animated]}><Image source={{ uri }} contentFit="contain" style={{ width, height }} recyclingKey={uri} /></Animated.View></GestureDetector>;
}

const styles = StyleSheet.create({
  reader: { flex: 1, backgroundColor: '#101210' }, loading: { flex: 1, backgroundColor: '#101210', alignItems: 'center', justifyContent: 'center', padding: 32, gap: 13 },
  topControls: { position: 'absolute', top: 0, left: 0, right: 0, minHeight: 88, backgroundColor: 'rgba(13,15,13,.86)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 10, gap: 12 }, circle: { width: 43, height: 43, borderRadius: 22, backgroundColor: 'rgba(255,255,255,.08)', alignItems: 'center', justifyContent: 'center' }, titleCopy: { flex: 1, gap: 1 },
  bottomControls: { position: 'absolute', bottom: 0, left: 0, right: 0, minHeight: 82, backgroundColor: 'rgba(13,15,13,.88)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 12, gap: 12 }, pageInfo: { flexDirection: 'row', alignItems: 'baseline', minWidth: 52 }, scrub: { height: 3, flex: 1, borderRadius: 2, backgroundColor: '#41453F', overflow: 'hidden' }, scrubFill: { height: 3, backgroundColor: '#AFC2AA' },
  modalScrim: { position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,.62)' }, jumpCard: { marginHorizontal: 28, borderRadius: 22, backgroundColor: '#242824', padding: 22, gap: 17 }, jumpRow: { flexDirection: 'row', alignItems: 'center', gap: 12 }, jumpInput: { flex: 1, height: 52, borderRadius: 14, borderWidth: 1, borderColor: '#474C45', color: '#ECE9E0', fontFamily: fonts.regular, fontSize: 17, paddingHorizontal: 14 }, readerButton: { minHeight: 45, borderRadius: 99, backgroundColor: '#D7DFD2', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
});
