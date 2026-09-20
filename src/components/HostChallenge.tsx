import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import WebView from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useYomuTheme } from '@/theme/theme';
import { YomuNative } from '@/services/native';
import { InkButton } from './InkButton';
import { YomuText } from './YomuText';

type Props = {
  hostUrl: string;
  onClose: () => void;
  onRetry: () => void;
};

export function HostChallenge({ hostUrl, onClose, onRetry }: Props) {
  const { colors } = useYomuTheme();
  const insets = useSafeAreaInsets();
  const host = new URL(hostUrl).hostname;
  const [hasClearance, setHasClearance] = useState(false);

  useEffect(() => {
    let active = true;
    const check = () => {
      void YomuNative?.hasChallengeClearance(hostUrl)
        .then((value) => {
          if (active) setHasClearance(value);
        })
        .catch(() => undefined);
    };
    check();
    const timer = setInterval(check, 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [hostUrl]);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.container,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Close verification"
            onPress={onClose}
            style={[styles.close, { backgroundColor: colors.elevated }]}
          >
            <Ionicons name="close" size={22} color={colors.ink} />
          </Pressable>
          <View style={styles.heading}>
            <YomuText variant="label">Verify file host</YomuText>
            <YomuText variant="caption" muted numberOfLines={1}>
              {host}
            </YomuText>
          </View>
        </View>
        <YomuText muted style={styles.instructions}>
          {hasClearance
            ? 'Browser clearance found. When the check finishes, try this copy again in Yomu.'
            : 'Complete the host’s browser check below. Then tap Try again to open this copy in Yomu.'}
        </YomuText>
        <WebView
          source={{ uri: hostUrl }}
          originWhitelist={['https://*', 'http://*']}
          javaScriptEnabled
          domStorageEnabled
          thirdPartyCookiesEnabled
          sharedCookiesEnabled
          incognito={false}
          onShouldStartLoadWithRequest={({ url }) =>
            !/\.(?:cbz|cbr|zip|rar)(?:[?#]|$)/i.test(url)
          }
          style={[styles.webView, { backgroundColor: colors.elevated }]}
          startInLoadingState
        />
        <View style={styles.footer}>
          <YomuText variant="caption" muted>
            If verification does not work here, use another copy or download in
            your browser and import it.
          </YomuText>
          <InkButton
            label="Try again"
            icon="refresh-outline"
            onPress={onRetry}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  close: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { flex: 1, gap: 2 },
  instructions: { paddingHorizontal: 20, paddingBottom: 12 },
  webView: { flex: 1 },
  footer: { padding: 20, gap: 12 },
});
