import { useColorScheme } from 'react-native';
import { useAppStore } from '@/state/appStore';

export const lightColors = {
  background: '#F7F7F4',
  surface: '#EEEEEA',
  elevated: '#FFFFFF',
  ink: '#272925',
  secondaryInk: '#6D6E65',
  faintInk: '#929287',
  moss: '#526755',
  mossSoft: '#D7DFD2',
  persimmon: '#A85C42',
  line: '#D8D9D3',
  shadow: '#322D24',
  reader: '#171816',
  danger: '#9B473F',
};

export const darkColors = {
  background: '#1C1F1B',
  surface: '#252923',
  elevated: '#2E322C',
  ink: '#E6E1D5',
  secondaryInk: '#B3B2A8',
  faintInk: '#81857B',
  moss: '#9EB39A',
  mossSoft: '#344337',
  persimmon: '#CE8064',
  line: '#3B4039',
  shadow: '#000000',
  reader: '#0E100E',
  danger: '#DE887E',
};

export type Colors = typeof lightColors;

export function useYomuTheme() {
  const system = useColorScheme();
  const mode = useAppStore((state) => state.themeMode);
  const dark = mode === 'dark' || (mode === 'system' && system === 'dark');
  return { colors: dark ? darkColors : lightColors, dark, mode };
}

export const fonts = {
  regular: 'DMSans_500Medium',
  medium: 'DMSans_600SemiBold',
  semibold: 'DMSans_700Bold',
  wordmark: 'NotoSerifJP_700Bold',
};
