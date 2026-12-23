import { useColorScheme } from 'react-native';
import { resolveColors } from '@yomu/core';
import { useAppStore } from '@/state/appStore';

export { darkColors, lightColors } from '@yomu/core';
export type { Colors } from '@yomu/core';

export function useYomuTheme() {
  const system = useColorScheme();
  const mode = useAppStore((state) => state.themeMode);
  return { ...resolveColors(mode, system === 'dark'), mode };
}

export const fonts = {
  regular: 'DMSans_500Medium',
  medium: 'DMSans_600SemiBold',
  semibold: 'DMSans_700Bold',
  wordmark: 'NotoSerifJP_700Bold',
};
