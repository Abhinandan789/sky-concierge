import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { SkyProvider } from "../src/store";
import { palette } from "../src/theme";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SkyProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: palette.background },
          }}
        />
      </SkyProvider>
    </SafeAreaProvider>
  );
}
