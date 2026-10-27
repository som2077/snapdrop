import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "../theme/colors";
import { PermissionService } from "../services/permissionService";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

interface InitialPermissionModalProps {
  onComplete?: () => void;
}

export const InitialPermissionModal: React.FC<InitialPermissionModalProps> = ({
  onComplete,
}) => {
  const [visible, setVisible] = useState(false);
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    checkFirstLaunch();
  }, []);

  const checkFirstLaunch = async () => {
    const hasRequested =
      await PermissionService.hasRequestedInitialPermissions();
    if (!hasRequested) {
      const alreadyGranted =
        await PermissionService.checkPermissionsGranted();
      if (!alreadyGranted) {
        setVisible(true);
      } else {
        await PermissionService.markInitialPermissionsRequested();
      }
    }
  };

  const handleGrant = async () => {
    setRequesting(true);
    try {
      await PermissionService.requestAllPermissions();
    } finally {
      setRequesting(false);
      setVisible(false);
      if (onComplete) onComplete();
    }
  };

  const handleSkip = async () => {
    await PermissionService.markInitialPermissionsRequested();
    setVisible(false);
    if (onComplete) onComplete();
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleSkip}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          {/* Header Icon */}
          <View style={styles.iconCircle}>
            <Ionicons name="shield-checkmark" size={36} color={Colors.primary} />
          </View>

          <Text style={styles.title}>Welcome to SnapDrop</Text>
          <Text style={styles.subtitle}>
            To save downloaded videos and media directly into your phone's Gallery,
            SnapDrop needs the following permissions:
          </Text>

          {/* Permissions List */}
          <View style={styles.list}>
            <View style={styles.item}>
              <View style={[styles.itemIcon, { backgroundColor: "rgba(56, 189, 248, 0.15)" }]}>
                <Ionicons name="images" size={20} color="#38BDF8" />
              </View>
              <View style={styles.itemTextContainer}>
                <Text style={styles.itemTitle}>Photos & Videos Gallery</Text>
                <Text style={styles.itemDesc}>
                  Save HD/4K videos and reels directly into your DCIM Gallery.
                </Text>
              </View>
            </View>

            <View style={styles.item}>
              <View style={[styles.itemIcon, { backgroundColor: "rgba(192, 132, 252, 0.15)" }]}>
                <Ionicons name="musical-notes" size={20} color="#C084FC" />
              </View>
              <View style={styles.itemTextContainer}>
                <Text style={styles.itemTitle}>Music & Audio Files</Text>
                <Text style={styles.itemDesc}>
                  Store converted MP3 music tracks in your audio library.
                </Text>
              </View>
            </View>

            {Platform.OS === "android" && (
              <View style={styles.item}>
                <View style={[styles.itemIcon, { backgroundColor: "rgba(16, 185, 129, 0.15)" }]}>
                  <Ionicons name="notifications" size={20} color="#10B981" />
                </View>
                <View style={styles.itemTextContainer}>
                  <Text style={styles.itemTitle}>Download Notifications</Text>
                  <Text style={styles.itemDesc}>
                    Display live download progress and alert when done.
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* Action Buttons */}
          <TouchableOpacity
            style={styles.grantButton}
            onPress={handleGrant}
            disabled={requesting}
            activeOpacity={0.85}
          >
            <Ionicons
              name="checkmark-circle"
              size={20}
              color="#000000"
              style={{ marginRight: 8 }}
            />
            <Text style={styles.grantButtonText}>
              {requesting ? "Requesting..." : "Allow All Permissions"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.skipButton}
            onPress={handleSkip}
            activeOpacity={0.7}
          >
            <Text style={styles.skipButtonText}>Not Now</Text>
          </TouchableOpacity>

          {/* Fair-Use Disclaimer (Section 16.2) */}
          <Text style={styles.fairUseFooterText}>
            By proceeding, you agree to download only publicly available content that you have the right or permission to use.
          </Text>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.85)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  card: {
    width: Math.min(SCREEN_WIDTH - 36, 360),
    backgroundColor: Colors.backgroundCard,
    borderRadius: 20,
    paddingVertical: 28,
    paddingHorizontal: 22,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.6,
    shadowRadius: 24,
    elevation: 25,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "rgba(255, 193, 7, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(255, 193, 7, 0.25)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: Colors.text,
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 20,
    paddingHorizontal: 6,
  },
  list: {
    width: "100%",
    marginBottom: 22,
  },
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 14,
  },
  itemIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
    marginTop: 2,
  },
  itemTextContainer: {
    flex: 1,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.text,
    marginBottom: 2,
  },
  itemDesc: {
    fontSize: 12,
    color: Colors.textMuted,
    lineHeight: 16,
  },
  grantButton: {
    width: "100%",
    backgroundColor: Colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    borderRadius: 16,
    marginBottom: 10,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  grantButtonText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#000000",
  },
  skipButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  skipButtonText: {
    fontSize: 13,
    fontWeight: "500",
    color: Colors.textMuted,
  },
  fairUseFooterText: {
    color: "#64748B",
    fontSize: 10,
    textAlign: "center",
    marginTop: 14,
    lineHeight: 14,
    paddingHorizontal: 8,
  },
});
