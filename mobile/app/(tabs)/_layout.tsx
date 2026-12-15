import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import { Platform } from "react-native";

import { palette } from "../../src/theme";

/**
 * Floating tab bar: a rounded pill that sits above the content, so the sky
 * background stays visible edge to edge.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.dim,
        tabBarShowLabel: true,
        tabBarStyle: {
          position: "absolute",
          left: 14,
          right: 14,
          bottom: Platform.OS === "ios" ? 24 : 16,
          height: 74,
          backgroundColor: "rgba(9, 11, 20, 0.96)",
          borderColor: palette.border,
          borderTopWidth: 1,
          borderWidth: 1,
          borderRadius: 28,
          paddingTop: 10,
          paddingBottom: 12,
          elevation: 18,
          shadowColor: "#000",
          shadowOpacity: 0.5,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 10 },
        },
        tabBarLabelStyle: { fontSize: 10, fontWeight: "600", marginTop: -2 },
        tabBarItemStyle: { borderRadius: 18 },
        sceneStyle: { backgroundColor: palette.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Tonight",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="moon" color={String(color)} size={size - 3} />
          ),
        }}
      />
      <Tabs.Screen
        name="passes"
        options={{
          title: "Passes",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="sparkles" color={String(color)} size={size - 3} />
          ),
        }}
      />
      <Tabs.Screen
        name="tracker"
        options={{
          title: "Tracker",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="compass" color={String(color)} size={size - 3} />
          ),
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: "Alerts",
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="notifications"
              color={String(color)}
              size={size - 3}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="options" color={String(color)} size={size - 3} />
          ),
        }}
      />
    </Tabs>
  );
}
