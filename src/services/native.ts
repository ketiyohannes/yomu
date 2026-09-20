import { requireOptionalNativeModule } from 'expo-modules-core';

export type NativeDownloadStatus = {
  id: string;
  state: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  bytesDownloaded: number;
  totalBytes?: number;
  destinationUri?: string;
  error?: string;
};

export type YomuNativeModule = {
  probeDownload(url: string): Promise<{
    resolvedUrl: string;
    rangeSupported: boolean;
    challengeRequired: boolean;
  }>;
  hasChallengeClearance(url: string): Promise<boolean>;
  enqueueDownload(
    url: string,
    fileName: string,
    wifiOnly: boolean,
  ): Promise<{ id: string; destinationUri: string }>;
  queryDownload(id: string): Promise<NativeDownloadStatus>;
  cancelDownload(id: string): Promise<void>;
  inspectArchive(
    archiveUri: string,
  ): Promise<{ pageCount: number; format: 'cbz' | 'cbr'; valid: boolean }>;
  prepareArchive(archiveUri: string, itemId: string): Promise<string[]>;
  clearArchiveCache(itemId: string): Promise<void>;
  inspectRemoteCbz(
    sourceUrl: string,
    sessionId: string,
    wifiOnly: boolean,
  ): Promise<{ pageCount: number; format: 'cbz'; rangeSupported: true }>;
  prepareRemotePage(
    sourceUrl: string,
    sessionId: string,
    pageIndex: number,
    wifiOnly: boolean,
  ): Promise<string>;
  clearRemoteCache(sessionId: string): Promise<void>;
};

export const YomuNative =
  requireOptionalNativeModule<YomuNativeModule>('YomuNative');
