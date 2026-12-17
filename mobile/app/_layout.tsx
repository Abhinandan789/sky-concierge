import * as Notifications from "expo-notifications";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { alertRoute, ensureNotificationChannel } from "../src/alerts";
import { SkyProvider } from "../src/store";
import { palette } from "../src/theme";

// Show alerts even while the app is open; background pushes are drawn by
// Android from the notification payload.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function RootLayout() {
  useEffect(() => {
    void ensureNotificationChannel().catch(() => undefined);

    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) {
        return;
      }
      const event = response.notification.request.content.data?.event;
      router.push(alertRoute(event));
      void Notifications.clearLastNotificationResponseAsync().catch(
        () => undefined,
      );
    };

    const subscription =
      Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync()
      .then(open)
      .catch(() => undefined);
    return () => subscription.remove();
  }, []);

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
