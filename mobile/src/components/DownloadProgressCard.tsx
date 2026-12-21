import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Colors } from "../theme/colors";
import { Design } from "../theme/design";

interface DownloadProgressCardProps {
  title: string;
  progress: number;
  onCancel: () => void;
}

export function DownloadProgressCard({ title, progress, onCancel }: DownloadProgressCardProps) {
  const percent = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.statusRow}>
          <Ionicons name="download-outline" size={16} color={Colors.primary} />
          <Text style={styles.statusLabel}>Downloading</Text>
        </View>
        <Text style={styles.percent}>{percent}%</Text>
      </View>
      <Text style={styles.title} numberOfLines={2}>{title}</Text>
      <View
        style={styles.track}
        accessibilityRole="progressbar"
        accessibilityLabel="Download progress"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
      >
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      <View style={styles.footer}>
        <Text style={styles.footerText}>
          {percent === 0 ? "Preparing your file…" : "Saving to your device…"}
        </Text>
        <TouchableOpacity
          onPress={onCancel}
          style={styles.cancelButton}
          accessibilityRole="button"
          accessibilityLabel="Cancel download"
          activeOpacity={0.7}
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Design.color.raised,
    marginHorizontal: Design.space.base,
    marginTop: Design.space.sm,
    marginBottom: Design.space.sm,
    paddingHorizontal: Design.space.base,
    paddingTop: Design.space.base,
    paddingBottom: Design.space.sm,
    borderRadius: 20,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Design.space.sm,
  },
  statusLabel: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: "700",
  },
  title: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 20,
    marginTop: Design.space.md,
  },
  percent: {
    color: Colors.primary,
    fontSize: 16,
    fontWeight: "700",
  },
  track: {
    height: 6,
    backgroundColor: "#303030",
    borderRadius: 3,
    marginTop: Design.space.base,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    backgroundColor: Colors.primary,
    borderRadius: 3,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: Design.space.sm,
  },
  footerText: {
    color: Colors.textSecondary,
    fontSize: 12,
    flex: 1,
  },
  cancelButton: {
    minWidth: Design.size.touch,
    minHeight: Design.size.touch,
    alignItems: "flex-end",
    justifyContent: "center",
    paddingLeft: Design.space.sm,
  },
  cancelText: {
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "700",
  },
});
