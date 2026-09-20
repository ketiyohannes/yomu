import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import type { DownloadJob } from '@/domain/models';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { downloadService } from '@/services/downloads/AndroidDownloadService';
import { reconcileDownloads } from '@/services/downloads/reconcileDownloads';
import { useAppStore } from '@/state/appStore';
import { useYomuTheme } from '@/theme/theme';
import { YomuText } from '@/components/YomuText';
import { Cover } from '@/components/Cover';
import { EmptyState } from '@/components/EmptyState';
import { InkButton } from '@/components/InkButton';

function fileSize(bytes?: number) {
  if (!bytes || bytes < 0) return 'Size unknown';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DownloadsScreen() {
  const { colors } = useYomuTheme();
  const wifiOnly = useAppStore((state) => state.wifiOnly);
  const setWifiOnly = useAppStore((state) => state.setWifiOnly);
  const refreshLibrary = useAppStore((state) => state.refreshLibrary);
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const reconcile = useCallback(async () => {
    try {
      const result = await reconcileDownloads();
      setJobs(result.jobs);
      if (result.libraryChanged) refreshLibrary();
    } finally {
      setRefreshing(false);
    }
  }, [refreshLibrary]);

  useFocusEffect(
    useCallback(() => {
      void reconcile();
    }, [reconcile]),
  );
  useEffect(() => {
    if (!jobs.some((job) => job.state === 'queued' || job.state === 'running'))
      return;
    const timer = setInterval(() => void reconcile(), 1800);
    return () => clearInterval(timer);
  }, [jobs, reconcile]);

  const cancel = async (job: DownloadJob) => {
    await downloadService.cancel(job);
    const updated = {
      ...job,
      state: 'cancelled' as const,
      updatedAt: new Date().toISOString(),
    };
    await libraryRepository.saveDownload(updated);
    void reconcile();
  };

  const retry = async (job: DownloadJob) => {
    try {
      const replacement = await downloadService.retry(job, wifiOnly);
      await libraryRepository.saveDownload(replacement);
      void reconcile();
    } catch (error) {
      Alert.alert(
        'Retry failed',
        error instanceof Error
          ? error.message
          : 'Could not restart the download.',
      );
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.moss}
          onRefresh={() => {
            setRefreshing(true);
            void reconcile();
          }}
        />
      }
    >
      <View style={styles.intro}>
        <YomuText variant="hero" style={{ fontSize: 31 }}>
          Downloads
        </YomuText>
        <YomuText muted>
          Transfers continue through Android, even when Yomu is closed.
        </YomuText>
      </View>
      <View style={[styles.wifi, { backgroundColor: colors.mossSoft }]}>
        <View style={[styles.wifiIcon, { backgroundColor: colors.elevated }]}>
          <Ionicons name="wifi-outline" size={21} color={colors.moss} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <YomuText variant="label">Wi-Fi only</YomuText>
          <YomuText variant="caption" muted>
            Apply to new downloads
          </YomuText>
        </View>
        <Switch
          value={wifiOnly}
          onValueChange={(value) => void setWifiOnly(value)}
          trackColor={{ false: colors.line, true: colors.moss }}
          thumbColor={colors.elevated}
        />
      </View>
      {!jobs.length ? (
        <EmptyState
          icon="arrow-down-circle-outline"
          title="No downloads yet"
          message="Choose a direct copy in Discover. Browser downloads can be imported from your Library."
          action={
            <InkButton
              label="Browse comics"
              icon="compass-outline"
              onPress={() => router.replace('/')}
            />
          }
        />
      ) : (
        <View style={styles.jobs}>
          {jobs.map((job) => (
            <DownloadRow
              key={job.id}
              job={job}
              onCancel={() => void cancel(job)}
              onRetry={() => void retry(job)}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function DownloadRow({
  job,
  onCancel,
  onRetry,
}: {
  job: DownloadJob;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const { colors } = useYomuTheme();
  const active = job.state === 'queued' || job.state === 'running';
  const icon =
    job.state === 'completed'
      ? 'checkmark'
      : job.state === 'failed'
        ? 'alert'
        : job.state === 'cancelled'
          ? 'close'
          : 'arrow-down';
  const denied =
    job.state === 'failed' && /403|denied access/i.test(job.error ?? '');
  return (
    <View
      style={[
        styles.job,
        { backgroundColor: colors.elevated, borderColor: colors.line },
      ]}
    >
      <Cover uri={job.coverUrl} width={58} />
      <View style={styles.jobCopy}>
        <YomuText variant="label" numberOfLines={2}>
          {job.title}
        </YomuText>
        <YomuText variant="caption" muted>
          {job.state === 'queued'
            ? 'Waiting for Android'
            : job.state === 'running'
              ? `${Math.round(job.progress * 100)}% · ${fileSize(job.bytesDownloaded)}`
              : job.state === 'completed'
                ? 'Added to library'
                : (job.error ?? job.state)}
        </YomuText>
        {denied && job.sourcePageUrl ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/comic/[id]',
                params: { id: job.comicId, url: job.sourcePageUrl! },
              })
            }
          >
            <YomuText variant="caption" style={{ color: colors.moss }}>
              Choose another copy →
            </YomuText>
          </Pressable>
        ) : null}
        {active ? (
          <View style={[styles.track, { backgroundColor: colors.surface }]}>
            <View
              style={[
                styles.fill,
                {
                  backgroundColor: colors.moss,
                  width: `${Math.max(3, job.progress * 100)}%`,
                },
              ]}
            />
          </View>
        ) : null}
      </View>
      <View
        style={[
          styles.stateIcon,
          {
            backgroundColor:
              job.state === 'failed' ? `${colors.danger}20` : colors.mossSoft,
          },
        ]}
      >
        <Ionicons
          name={icon}
          size={18}
          color={job.state === 'failed' ? colors.danger : colors.moss}
        />
      </View>
      {active ? (
        <Pressable onPress={onCancel} style={styles.action}>
          <Ionicons
            name="close-outline"
            size={21}
            color={colors.secondaryInk}
          />
        </Pressable>
      ) : job.state === 'failed' || job.state === 'cancelled' ? (
        denied ? null : (
          <Pressable onPress={onRetry} style={styles.action}>
            <Ionicons name="refresh" size={19} color={colors.ink} />
          </Pressable>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 60, gap: 24 },
  intro: { paddingTop: 18, gap: 5 },
  wifi: {
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  wifiIcon: {
    width: 43,
    height: 43,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jobs: { gap: 11 },
  job: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 17,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  jobCopy: { flex: 1, gap: 4 },
  stateIcon: {
    width: 35,
    height: 35,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: { padding: 5 },
  track: { height: 3, borderRadius: 2, overflow: 'hidden', marginTop: 4 },
  fill: { height: 3, borderRadius: 2 },
});
