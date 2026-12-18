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
          <View style={styles.topRule} />
          <View style={styles.iconCircle}>
            <Ionicons name="shield-checkmark" size={30} color={Colors.primary} />
          </View>

          <Text style={styles.title}>Welcome to SnapDrop</Text>
          <Text style={styles.subtitle}>Allow access to save downloads to your device.</Text>

          {/* Permissions List */}
          <View style={styles.list}>
            <View style={styles.item}>
              <View style={[styles.itemIcon, { backgroundColor: "rgba(56, 189, 248, 0.15)" }]}>
                <Ionicons name="images" size={20} color="#38BDF8" />
              </View>
              <View style={styles.itemTextContainer}>
                <Text style={styles.itemTitle}>Photos & Videos Gallery</Text>
                <Text style={styles.itemDesc}>Save videos and photos to your gallery</Text>
              </View>
            </View>

            <View style={styles.item}>
              <View style={[styles.itemIcon, { backgroundColor: "rgba(192, 132, 252, 0.15)" }]}>
                <Ionicons name="musical-notes" size={20} color="#C084FC" />
              </View>
              <View style={styles.itemTextContainer}>
                <Text style={styles.itemTitle}>Music & Audio Files</Text>
                <Text style={styles.itemDesc}>Save MP3 files to your device</Text>
              </View>
            </View>

            {Platform.OS === "android" && (
              <View style={styles.item}>
                <View style={[styles.itemIcon, { backgroundColor: "rgba(16, 185, 129, 0.15)" }]}>
                  <Ionicons name="notifications" size={20} color="#10B981" />
                </View>
                <View style={styles.itemTextContainer}>
                  <Text style={styles.itemTitle}>Download Notifications</Text>
                  <Text style={styles.itemDesc}>Show download progress and completion</Text>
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
              {requesting ? "Requesting..." : "Continue"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.skipButton}
            onPress={handleSkip}
            activeOpacity={0.7}
          >
            <Text style={styles.skipButtonText}>Not Now</Text>
          </TouchableOpacity>

          <Text style={styles.fairUseFooterText}>
            Only download content you have permission to use.
          </Text>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.78)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  card: {
    width: Math.min(SCREEN_WIDTH - 40, 360),
    backgroundColor: "#000000",
    borderRadius: 18,
    paddingVertical: 24,
    paddingHorizontal: 22,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.6,
    shadowRadius: 24,
    elevation: 25,
  },
  topRule: {
    position: "absolute",
    top: 0,
    left: 22,
    right: 22,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#1D9BF0",
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(29, 155, 240, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(29, 155, 240, 0.28)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 14,
  },
  title: {
    fontSize: 19,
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
    marginBottom: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.12)",
  },
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 0,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.10)",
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
    paddingVertical: 12,
    borderRadius: 999,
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
    color: "#FFFFFF",
  },
  skipButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  skipButtonText: {
    fontSize: 13,
    fontWeight: "500",
    color: "#1D9BF0",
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
