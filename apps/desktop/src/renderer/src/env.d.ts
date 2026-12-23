import type { YomuApi } from '@shared/types';

declare global {
  interface Window {
    yomu: YomuApi;
  }
}
