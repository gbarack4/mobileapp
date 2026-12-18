import { useEffect, useState, type ReactNode } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { ChevronLeftIcon } from "../icons/dashboard-icons";
import { colors, spacing } from "../../constants/theme";
import {
  getAppSettings,
  setAppSettings,
  subscribeAppSettings,
  type AppSettings,
} from "../../services/app-settings";
import {
  BellRingIcon,
  CalendarPlusIcon,
  CalendarXIcon,
  ClockIcon,
  CreditCardIcon,
  GraduationCapIcon,
} from "./account-icons";
import { BlueToggle } from "./blue-toggle";
import { getSuprSendClient } from "@/services/suprsend";

type AppSettingsScreenProps = {
  onClose: () => void;
};

const ANDROID_RIPPLE =
  Platform.OS === "android" ? { color: "rgba(0, 0, 0, 0.06)" } : undefined;

type ToggleRowProps = {
  icon: ReactNode;
  label: string;
  subtitle: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  showDivider?: boolean;
};

function ToggleRow({
  icon,
  label,
  subtitle,
  value,
  onValueChange,
  showDivider = true,
}: Readonly<ToggleRowProps>) {
  return (
    <View>
      <View style={styles.row}>
        <View style={styles.iconTile}>{icon}</View>
        <View style={styles.rowText}>
          <Text style={styles.rowLabel}>{label}</Text>
          <Text style={styles.rowSubtitle}>{subtitle}</Text>
        </View>
        <BlueToggle
          value={value}
          onValueChange={onValueChange}
          accessibilityLabel={label}
        />
      </View>
      {showDivider ? <View style={styles.divider} /> : null}
    </View>
  );
}

export function AppSettingsScreen({
  onClose,
}: Readonly<AppSettingsScreenProps>) {
  const [settings, setSettings] = useState<AppSettings>(() => getAppSettings());

  useEffect(() => {
    return subscribeAppSettings(() => {
      setSettings(getAppSettings());
    });
  }, []);

  function updateSetting<K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K],
  ) {
    setAppSettings({ [key]: value });
    setSettings(getAppSettings());
  }

  async function handlePushNotificationsChange(enabled: boolean) {
    if (Platform.OS !== "web") {
      updateSetting("pushNotifications", enabled);
      return;
    }

    if (!enabled) {
      updateSetting("pushNotifications", false);
      return;
    }

    try {
      const suprSend = getSuprSendClient();

      const response = await suprSend.webpush.registerPush();

      console.log("SuprSend push registration:", response);

      updateSetting("pushNotifications", true);
    } catch (error) {
      console.error("Failed to enable push notifications:", error);

      updateSetting("pushNotifications", false);
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          onPress={onClose}
          hitSlop={8}
          android_ripple={ANDROID_RIPPLE}
          accessibilityLabel="Back"
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
        >
          <ChevronLeftIcon size={22} />
        </Pressable>

        <Text style={styles.headerTitle}>Notifications</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.description}>
          Manage how and when you receive notifications.
        </Text>

        <ToggleRow
          icon={<BellRingIcon size={24} />}
          label="Push notifications"
          subtitle="Allow notifications on this device."
          value={settings.pushNotifications}
          onValueChange={handlePushNotificationsChange}
        />

        <Text style={styles.sectionTitle}>Bookings & activity</Text>
        <ToggleRow
          icon={<CalendarPlusIcon size={24} />}
          label="New bookings"
          subtitle="When a student books a driving lesson."
          value={settings.newBookings}
          onValueChange={(value) => updateSetting("newBookings", value)}
        />
        <ToggleRow
          icon={<CalendarXIcon size={24} />}
          label="Booking cancellations"
          subtitle="When a driving lesson is cancelled."
          value={settings.bookingCancellations}
          onValueChange={(value) => updateSetting("bookingCancellations", value)}
        />
        <ToggleRow
          icon={<ClockIcon size={24} />}
          label="Lesson reminders"
          subtitle="30 minutes before your lesson starts."
          value={settings.lessonReminders}
          onValueChange={(value) => updateSetting("lessonReminders", value)}
        />
        <ToggleRow
          icon={<GraduationCapIcon size={24} />}
          label="School invitations"
          subtitle="When a driving school invites you to join."
          value={settings.schoolInvitations}
          onValueChange={(value) => updateSetting("schoolInvitations", value)}
        />
        <ToggleRow
          icon={<CreditCardIcon size={24} />}
          label="Payment alerts"
          subtitle="Payouts, failed charges, and Stripe updates."
          value={settings.paymentAlerts}
          onValueChange={(value) => updateSetting("paymentAlerts", value)}
          showDivider={false}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: -8,
  },
  headerTitle: {
    flex: 1,
    fontSize: 24,
    fontWeight: "600",
    color: colors.text,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxxl,
    gap: spacing.md,
  },
  description: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  sectionTitle: {
    marginTop: spacing.sm,
    fontSize: 13,
    fontWeight: "500",
    color: colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  iconTile: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.inputBackground,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    fontSize: 17,
    fontWeight: "500",
    color: colors.text,
  },
  rowSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginTop: spacing.sm,
  },
  pressed: {
    opacity: 0.85,
  },
});
