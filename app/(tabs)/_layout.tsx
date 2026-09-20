import { Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text } from 'react-native';
import { fonts, useYomuTheme } from '@/theme/theme';

export default function TabLayout() {
  const { colors } = useYomuTheme();
  return (
    <Tabs
      initialRouteName="index"
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTitleStyle: {
          fontFamily: fonts.semibold,
          color: colors.ink,
          fontSize: 19,
        },
        headerTitleAlign: 'left',
        headerRight: () => (
          <Pressable
            accessibilityLabel="Settings"
            onPress={() => router.push('/settings')}
            style={styles.settings}
          >
            <Ionicons name="options-outline" size={21} color={colors.ink} />
          </Pressable>
        ),
        tabBarStyle: {
          backgroundColor: colors.elevated,
          borderTopColor: colors.line,
          height: 72,
          paddingTop: 8,
          paddingBottom: 10,
        },
        tabBarActiveTintColor: colors.moss,
        tabBarInactiveTintColor: colors.faintInk,
        tabBarLabelStyle: {
          fontFamily: fonts.medium,
          fontSize: 10,
          letterSpacing: 0.45,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Library',
          headerTitle: () => (
            <Text style={[styles.wordmark, { color: colors.ink }]}>読む</Text>
          ),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="library-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: 'Search',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="search-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="downloads"
        options={{
          title: 'Downloads',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="arrow-down-circle-outline"
              color={color}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  settings: { padding: 12, marginRight: 8 },
  wordmark: {
    fontFamily: fonts.wordmark,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: 1.5,
  },
});
