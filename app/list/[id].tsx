import { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DraggableFlatList, {
  ScaleDecorator,
  type RenderItemParams,
} from 'react-native-draggable-flatlist';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { LibraryItem, ReadingList } from '@/domain/models';
import { libraryCoverUri, nextInReadingOrder } from '@/domain/libraryView';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { useAppStore } from '@/state/appStore';
import { fonts, useYomuTheme } from '@/theme/theme';
import { YomuText } from '@/components/YomuText';
import { Cover } from '@/components/Cover';
import { InkButton } from '@/components/InkButton';

export default function ReadingListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useYomuTheme();
  const refreshLibrary = useAppStore((state) => state.refreshLibrary);
  const [list, setList] = useState<ReadingList>();
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [allItems, setAllItems] = useState<LibraryItem[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState(false);
  const load = useCallback(async () => {
    const [result, library] = await Promise.all([
      libraryRepository.getReadingList(id),
      libraryRepository.listItems(),
    ]);
    if (result) {
      setList(result.list);
      setItems(result.items);
    }
    setAllItems(library);
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  if (!list)
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <YomuText muted>Opening reading list…</YomuText>
      </View>
    );
  const saveOrder = async (ordered: LibraryItem[]) => {
    setItems(ordered);
    await libraryRepository.setReadingListItems(
      list.id,
      ordered.map((item) => item.id),
    );
    refreshLibrary();
  };
  const remove = (item: LibraryItem) =>
    Alert.alert(
      'Remove from list?',
      `${item.displayTitle} will remain in your library.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          onPress: () =>
            void saveOrder(items.filter((entry) => entry.id !== item.id)),
        },
      ],
    );
  const continueReading = () => {
    const target = nextInReadingOrder(items);
    if (target)
      router.push({ pathname: '/reader/[id]', params: { id: target.id } });
  };
  const deleteList = () =>
    Alert.alert(
      'Delete this list?',
      'The comics and their reading progress will stay in your library.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete list',
          style: 'destructive',
          onPress: async () => {
            await libraryRepository.deleteReadingList(list.id);
            refreshLibrary();
            router.back();
          },
        },
      ],
    );
  const renderItem = ({
    item,
    drag,
    isActive,
    getIndex,
  }: RenderItemParams<LibraryItem>) => (
    <ScaleDecorator>
      <Pressable
        onPress={() =>
          router.push({ pathname: '/reader/[id]', params: { id: item.id } })
        }
        onLongPress={drag}
        disabled={isActive}
        style={[
          styles.issue,
          {
            backgroundColor: colors.elevated,
            borderColor: isActive ? colors.moss : colors.line,
          },
        ]}
      >
        <View style={[styles.order, { backgroundColor: colors.mossSoft }]}>
          <YomuText variant="caption" style={{ color: colors.moss }}>
            {(getIndex() ?? 0) + 1}
          </YomuText>
        </View>
        <Cover uri={libraryCoverUri(item)} width={53} />
        <View style={{ flex: 1, gap: 3 }}>
          <YomuText variant="label" numberOfLines={2}>
            {item.displayTitle}
          </YomuText>
          <YomuText variant="caption" muted>
            {item.status === 'completed'
              ? 'Finished'
              : item.status === 'reading'
                ? `Page ${item.currentPage + 1}`
                : 'Unread'}
          </YomuText>
        </View>
        <Pressable onPress={() => remove(item)} hitSlop={8}>
          <Ionicons name="close-outline" size={20} color={colors.faintInk} />
        </Pressable>
        <Ionicons
          name="reorder-three-outline"
          size={22}
          color={colors.faintInk}
        />
      </Pressable>
    </ScaleDecorator>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <DraggableFlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        onDragEnd={({ data }) => void saveOrder(data)}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.nav}>
              <Pressable
                onPress={() => router.back()}
                style={[styles.round, { backgroundColor: colors.elevated }]}
              >
                <Ionicons name="arrow-back" size={21} color={colors.ink} />
              </Pressable>
              <View style={styles.navActions}>
                <Pressable
                  onPress={() => setEditing(true)}
                  style={[styles.round, { backgroundColor: colors.elevated }]}
                >
                  <Ionicons
                    name="create-outline"
                    size={20}
                    color={colors.ink}
                  />
                </Pressable>
                <Pressable
                  onPress={deleteList}
                  style={[styles.round, { backgroundColor: colors.elevated }]}
                >
                  <Ionicons
                    name="trash-outline"
                    size={19}
                    color={colors.danger}
                  />
                </Pressable>
              </View>
            </View>
            <View style={styles.title}>
              <YomuText
                variant="caption"
                style={{ color: colors.persimmon, letterSpacing: 1.7 }}
              >
                READING LIST
              </YomuText>
              <YomuText variant="hero" style={{ fontSize: 31 }}>
                {list.name}
              </YomuText>
              {list.description ? (
                <YomuText muted>{list.description}</YomuText>
              ) : null}
              <YomuText variant="caption" muted>
                {items.length} {items.length === 1 ? 'comic' : 'comics'} · Hold
                and drag to reorder
              </YomuText>
            </View>
            <View style={styles.actions}>
              <InkButton
                label={
                  items.some((item) => item.status === 'reading')
                    ? 'Continue'
                    : 'Start reading'
                }
                icon="book-outline"
                onPress={continueReading}
                disabled={!items.length}
              />
              <InkButton
                label="Add comics"
                icon="add"
                kind="soft"
                onPress={() => setChoosing(true)}
              />
            </View>
            <YomuText
              variant="caption"
              style={{ color: colors.persimmon, letterSpacing: 1.7 }}
            >
              READING ORDER
            </YomuText>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="list-outline" size={32} color={colors.moss} />
            <YomuText variant="title" style={{ fontSize: 20 }}>
              This list is waiting
            </YomuText>
            <YomuText muted style={{ textAlign: 'center' }}>
              Add comics from your library, then drag them into reading order.
            </YomuText>
            <InkButton
              label="Add comics"
              icon="add"
              onPress={() => setChoosing(true)}
            />
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
        ListFooterComponent={<View style={{ height: 50 }} />}
      />
      <ChooseItemsModal
        visible={choosing}
        allItems={allItems}
        selected={items}
        onClose={() => setChoosing(false)}
        onSave={(next) => {
          setChoosing(false);
          void saveOrder(next);
        }}
      />
      <EditListModal
        visible={editing}
        list={list}
        onClose={() => setEditing(false)}
        onDone={() => {
          setEditing(false);
          refreshLibrary();
          void load();
        }}
      />
    </View>
  );
}

function ChooseItemsModal({
  visible,
  allItems,
  selected,
  onClose,
  onSave,
}: {
  visible: boolean;
  allItems: LibraryItem[];
  selected: LibraryItem[];
  onClose: () => void;
  onSave: (items: LibraryItem[]) => void;
}) {
  const { colors } = useYomuTheme();
  const [ids, setIds] = useState<string[]>(selected.map((item) => item.id));
  const toggle = (id: string) =>
    setIds((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id],
    );
  const save = () => {
    const existing = selected.filter((item) => ids.includes(item.id));
    const additions = allItems.filter(
      (item) =>
        ids.includes(item.id) && !existing.some((old) => old.id === item.id),
    );
    onSave([...existing, ...additions]);
  };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.modalPage, { backgroundColor: colors.background }]}>
        <View style={styles.modalNav}>
          <Pressable onPress={onClose}>
            <YomuText variant="label" muted>
              Cancel
            </YomuText>
          </Pressable>
          <YomuText variant="title" style={{ fontSize: 20 }}>
            Add comics
          </YomuText>
          <Pressable onPress={save}>
            <YomuText variant="label" style={{ color: colors.moss }}>
              Done
            </YomuText>
          </Pressable>
        </View>
        <DraggableFlatList
          data={allItems}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => toggle(item.id)}
              style={[styles.pickRow, { borderColor: colors.line }]}
            >
              <Cover uri={libraryCoverUri(item)} width={43} />
              <YomuText variant="label" numberOfLines={2} style={{ flex: 1 }}>
                {item.displayTitle}
              </YomuText>
              <Ionicons
                name={
                  ids.includes(item.id) ? 'checkmark-circle' : 'ellipse-outline'
                }
                size={23}
                color={ids.includes(item.id) ? colors.moss : colors.faintInk}
              />
            </Pressable>
          )}
          ItemSeparatorComponent={() => <View style={{ height: 7 }} />}
        />
      </View>
    </Modal>
  );
}

function EditListModal({
  visible,
  list,
  onClose,
  onDone,
}: {
  visible: boolean;
  list: ReadingList;
  onClose: () => void;
  onDone: () => void;
}) {
  const { colors } = useYomuTheme();
  const [name, setName] = useState(list.name);
  const [description, setDescription] = useState(list.description ?? '');
  const save = async () => {
    if (!name.trim()) return;
    await libraryRepository.updateReadingList(
      list.id,
      name.trim(),
      description.trim() || undefined,
    );
    onDone();
  };
  return (
    <Modal visible={visible} transparent animationType="slide">
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: colors.elevated }]}>
        <YomuText variant="title">Edit reading list</YomuText>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name"
          placeholderTextColor={colors.faintInk}
          style={[
            styles.input,
            {
              color: colors.ink,
              borderColor: colors.line,
              fontFamily: fonts.regular,
            },
          ]}
        />
        <TextInput
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder="Description"
          placeholderTextColor={colors.faintInk}
          style={[
            styles.input,
            {
              height: 82,
              color: colors.ink,
              borderColor: colors.line,
              fontFamily: fonts.regular,
              textAlignVertical: 'top',
              paddingTop: 12,
            },
          ]}
        />
        <InkButton label="Save changes" onPress={() => void save()} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 20 },
  header: { gap: 22, paddingBottom: 20 },
  nav: { flexDirection: 'row', justifyContent: 'space-between' },
  navActions: { flexDirection: 'row', gap: 9 },
  round: {
    width: 43,
    height: 43,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { gap: 7 },
  actions: { flexDirection: 'row', gap: 9 },
  issue: {
    minHeight: 88,
    borderRadius: 16,
    borderWidth: 1,
    padding: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  order: {
    width: 27,
    height: 27,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { padding: 42, alignItems: 'center', gap: 12 },
  modalPage: { flex: 1, padding: 20, paddingTop: 58 },
  modalNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 22,
  },
  pickRow: {
    minHeight: 66,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scrim: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(8,10,8,.48)',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 36,
    gap: 14,
  },
  input: {
    minHeight: 49,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
});
