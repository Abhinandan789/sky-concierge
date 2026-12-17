import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";

import { formatCoordinates } from "@sky/core/format";
import { ALERT_EVENT_TYPES, type AlertEventType } from "@sky/core/types";

import {
  ALERT_EVENT_OPTIONS,
  alertErrorMessage,
  notificationsAllowed,
  readAlertPrefs,
  registerForAlerts,
  requestNotificationsPermission,
  saveAlertPrefs,
  unregisterFromAlerts,
  type AlertPrefs,
} from "../../src/alerts";
import { Card, Screen } from "../../src/components/Frame";
import { Section } from "../../src/components/Section";
import { placeLabel } from "../../src/location";
import { useSky } from "../../src/store";
import { palette } from "../../src/theme";

const BLOCKED_MESSAGE =
  "Notifications are blocked for Sky Concierge. Allow them in Android settings.";

export default function AlertsScreen() {
  const { ready, place } = useSky();
  const [prefs, setPrefs] = useState<AlertPrefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Latest values for the focus refresh, so it re-runs only on tab focus.
  const current = useRef<{ place: typeof place; prefs: AlertPrefs | null }>({
    place,
    prefs: null,
  });
  current.current = { place, prefs };

  useEffect(() => {
    void readAlertPrefs().then(setPrefs);
  }, []);

  // Coming back to this tab refreshes the server without any tap: with alerts
  // on it updates token, place and events; with alerts off and an unfinished
  // opt-out it retries the server opt-out.
  useFocusEffect(
    useCallback(() => {
      const { place: at, prefs: saved } = current.current;
      let active = true;
      if (saved?.enabled) {
        void (async () => {
          try {
            if (!(await notificationsAllowed())) {
              if (active) {
                setError(BLOCKED_MESSAGE);
              }
              return;
            }
            await registerForAlerts(at, saved.events);
            if (active) {
              setError(null);
            }
          } catch (problem) {
            if (active) {
              setError(alertErrorMessage(problem));
            }
          }
        })();
      } else if (saved?.optOutPending) {
        void (async () => {
          try {
            await unregisterFromAlerts();
            await saveAlertPrefs({
              ...saved,
              enabled: false,
              optOutPending: false,
            });
            if (active) {
              setPrefs((prev) =>
                prev ? { ...prev, optOutPending: false } : prev,
              );
              setError(null);
            }
          } catch (problem) {
            if (active) {
              setError(alertErrorMessage(problem));
            }
          }
        })();
      }
      return () => {
        active = false;
      };
    }, []),
  );

  const persist = async (next: AlertPrefs) => {
    setPrefs(next);
    await saveAlertPrefs(next);
  };

  const turnOn = async () => {
    if (!prefs) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!(await requestNotificationsPermission())) {
        throw new Error(BLOCKED_MESSAGE);
      }
      await registerForAlerts(place, prefs.events);
      await persist({ ...prefs, enabled: true, optOutPending: false });
    } catch (problem) {
      setError(alertErrorMessage(problem));
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    if (!prefs) {
      return;
    }
    setBusy(true);
    setError(null);
    // Off is saved first, so the switch always turns off on this phone even
    // when there is no push token or the server cannot be reached. The pending
    // flag keeps the server opt-out queued until it succeeds.
    const next = { ...prefs, enabled: false, optOutPending: true };
    await persist(next);
    try {
      await unregisterFromAlerts();
      await persist({ ...next, optOutPending: false });
    } catch (problem) {
      setError(alertErrorMessage(problem));
    } finally {
      setBusy(false);
    }
  };

  const retryOptOut = async () => {
    if (!prefs) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await unregisterFromAlerts();
      await persist({ ...prefs, enabled: false, optOutPending: false });
    } catch (problem) {
      setError(alertErrorMessage(problem));
    } finally {
      setBusy(false);
    }
  };

  const syncNow = async (events: AlertEventType[]) => {
    setBusy(true);
    setError(null);
    try {
      if (!(await notificationsAllowed())) {
        throw new Error(BLOCKED_MESSAGE);
      }
      await registerForAlerts(place, events);
    } catch (problem) {
      setError(alertErrorMessage(problem));
    } finally {
      setBusy(false);
    }
  };

  const toggleEvent = async (key: AlertEventType) => {
    if (!prefs || busy) {
      return;
    }
    const active = prefs.events.includes(key);
    if (active && prefs.events.length === 1) {
      setError("Keep at least one alert type on.");
      return;
    }
    const picked = active
      ? prefs.events.filter((event) => event !== key)
      : [...prefs.events, key];
    const events = ALERT_EVENT_TYPES.filter((event) => picked.includes(event));
    const next = { ...prefs, events };
    setError(null);
    await persist(next);
    if (next.enabled) {
      await syncNow(events);
    }
  };

  if (!ready || !prefs) {
    return (
      <Screen>
        <View style={styles.loading}>
          <ActivityIndicator color={palette.accent} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Alerts</Text>

        <Section title="This phone">
          <Card style={styles.card}>
            <View style={styles.switchRow}>
              <View style={styles.switchText}>
                <Text style={styles.rowTitle}>Phone alerts</Text>
                <Text style={styles.note}>
                  {prefs.enabled ? "On — this phone gets alerts." : "Off"}
                </Text>
              </View>
              {busy ? (
                <ActivityIndicator color={palette.accent} />
              ) : (
                <Switch
                  value={prefs.enabled}
                  onValueChange={(value) => {
                    if (value) {
                      void turnOn();
                    } else {
                      void turnOff();
                    }
                  }}
                  disabled={busy}
                  trackColor={{
                    false: "rgba(255, 255, 255, 0.14)",
                    true: "rgba(103, 232, 249, 0.45)",
                  }}
                  thumbColor={prefs.enabled ? palette.accent : "#cbd5e1"}
                />
              )}
            </View>
            <Text style={styles.note}>
              The Sky Concierge server checks the sky and sends a notification
              to this phone.
            </Text>
          </Card>
        </Section>

        <Section title="Send me">
          <Card style={styles.card}>
            <View style={styles.chips}>
              {ALERT_EVENT_OPTIONS.map((option) => {
                const active = prefs.events.includes(option.key);
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => void toggleEvent(option.key)}
                    style={({ pressed }) => [
                      styles.option,
                      active && styles.optionActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.optionHead}>
                      <Ionicons
                        name={active ? "checkmark-circle" : "ellipse-outline"}
                        size={16}
                        color={active ? palette.accent : palette.dim}
                      />
                      <Text
                        style={[
                          styles.optionLabel,
                          active && styles.optionLabelActive,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </View>
                    <Text style={styles.note}>{option.note}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        </Section>

        <Section title="Where">
          <Card style={styles.card}>
            <Text style={styles.rowTitle}>{placeLabel(place)}</Text>
            <Text style={styles.note}>
              {formatCoordinates(place.lat, place.lon)}
            </Text>
            <Text style={styles.note}>
              Alerts use the place on the Tonight tab. Change it there and the
              next visit to this tab updates the server.
            </Text>
          </Card>
        </Section>

        {error ? (
          <Card style={styles.errorCard}>
            <View style={styles.errorHead}>
              <Ionicons
                name="alert-circle-outline"
                size={16}
                color={palette.amber}
              />
              <Text style={styles.errorTitle}>Alerts need attention</Text>
            </View>
            <Text style={styles.errorText}>{error}</Text>
            {(prefs.enabled || prefs.optOutPending) && !busy ? (
              <Pressable
                onPress={() =>
                  void (prefs.enabled ? syncNow(prefs.events) : retryOptOut())
                }
                style={({ pressed }) => [
                  styles.retry,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="refresh" size={13} color={palette.accent} />
                <Text style={styles.retryLabel}>Try again</Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        <Text style={styles.footNote}>
          Checks run every 15 minutes. A pass alert comes about an hour before a
          visible pass. Aurora alerts come when the forecast reaches your
          latitude. Shower alerts come up to three days before a peak.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 18,
    paddingBottom: 120,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  loading: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
  },
  title: {
    color: palette.text,
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  card: {
    gap: 10,
    padding: 16,
  },
  switchRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  switchText: {
    flex: 1,
    gap: 4,
    paddingRight: 12,
  },
  rowTitle: {
    color: palette.text,
    fontSize: 16,
    fontWeight: "600",
  },
  note: {
    color: palette.dim,
    fontSize: 12,
    lineHeight: 18,
  },
  chips: {
    gap: 8,
  },
  option: {
    borderColor: palette.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  optionActive: {
    backgroundColor: palette.accentSoft,
    borderColor: "rgba(103, 232, 249, 0.4)",
  },
  optionHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  optionLabel: {
    color: palette.muted,
    fontSize: 14,
    fontWeight: "600",
  },
  optionLabelActive: {
    color: palette.accent,
  },
  pressed: {
    opacity: 0.65,
  },
  errorCard: {
    borderColor: "rgba(251, 191, 36, 0.35)",
    gap: 8,
    padding: 16,
  },
  errorHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  errorTitle: {
    color: palette.amber,
    fontSize: 13,
    fontWeight: "700",
  },
  errorText: {
    color: palette.textSoft,
    fontSize: 13,
    lineHeight: 19,
  },
  retry: {
    alignItems: "center",
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: 6,
    paddingVertical: 4,
  },
  retryLabel: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: "600",
  },
  footNote: {
    color: palette.dim,
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
  },
});
