import type { TextProps } from 'react-native';
import { Text } from 'react-native';
import { fonts, useYomuTheme } from '@/theme/theme';

type Props = TextProps & {
  variant?: 'body' | 'label' | 'title' | 'hero' | 'caption';
  muted?: boolean;
};

export function YomuText({ variant = 'body', muted, style, ...props }: Props) {
  const { colors } = useYomuTheme();
  const presets = {
    body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23 },
    label: {
      fontFamily: fonts.medium,
      fontSize: 13,
      lineHeight: 18,
      letterSpacing: 0.45,
    },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 24,
      lineHeight: 32,
      letterSpacing: -0.4,
    },
    hero: {
      fontFamily: fonts.semibold,
      fontSize: 34,
      lineHeight: 42,
      letterSpacing: -1,
    },
    caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 17 },
  } as const;
  return (
    <Text
      {...props}
      style={[
        presets[variant],
        { color: muted ? colors.secondaryInk : colors.ink },
        style,
      ]}
    />
  );
}
