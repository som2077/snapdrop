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
import { Design } from "../theme/design";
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
    let active = true;
    PermissionService.hasRequestedInitialPermissions().then(async (requested) => {
      if (requested) return;
      const granted = await PermissionService.checkPermissionsGranted();
      if (!active) return;
      if (granted) await PermissionService.markInitialPermissionsRequested();
      else setVisible(true);
    });
    return () => { active = false; };
  }, []);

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
          <View style={styles.iconCircle}>
            <Ionicons name="shield-checkmark" size={28} color={Colors.primary} />
          </View>

          <Text style={styles.title}>Welcome to SnapDrop</Text>
          <Text style={styles.subtitle}>Allow access to save downloads to your device.</Text>

          {/* Permissions List */}
          <View style={styles.list}>
            <View style={styles.item}>
              <View style={styles.itemIcon}>
                <Ionicons name="images-outline" size={20} color={Colors.primary} />
              </View>
              <View style={styles.itemTextContainer}>
                <Text style={styles.itemTitle}>Photos & Videos Gallery</Text>
                <Text style={styles.itemDesc}>Save videos and photos to your gallery</Text>
              </View>
            </View>

            <View style={[styles.item, Platform.OS !== "android" && styles.itemLast]}>
              <View style={styles.itemIcon}>
                <Ionicons name="musical-notes-outline" size={20} color={Colors.primary} />
              </View>
              <View style={styles.itemTextContainer}>
                <Text style={styles.itemTitle}>Music & Audio Files</Text>
                <Text style={styles.itemDesc}>Save MP3 files to your device</Text>
              </View>
            </View>

            {Platform.OS === "android" && (
              <View style={[styles.item, styles.itemLast]}>
                <View style={styles.itemIcon}>
                  <Ionicons name="notifications-outline" size={20} color={Colors.primary} />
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
            style={[styles.grantButton, requesting && styles.grantButtonDisabled]}
            onPress={handleGrant}
            disabled={requesting}
            accessibilityRole="button"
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
            disabled={requesting}
            accessibilityRole="button"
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
    backgroundColor: Design.color.modalDim,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: Design.space.lg,
  },
  card: {
    width: Math.min(SCREEN_WIDTH - 40, 380),
    backgroundColor: Design.color.card,
    borderRadius: Design.radius.sheet,
    paddingTop: Design.space.xl,
    paddingBottom: Design.space.lg,
    paddingHorizontal: Design.space.lg,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Design.color.hairline,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 20,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primaryMuted,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: Design.space.base,
  },
  title: {
    fontSize: 21,
    fontWeight: "700",
    color: Colors.text,
    textAlign: "center",
    marginBottom: Design.space.sm,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: Design.space.xl,
    paddingHorizontal: Design.space.sm,
  },
  list: {
    width: "100%",
    marginBottom: Design.space.xl,
    paddingHorizontal: Design.space.md,
    backgroundColor: Design.color.raised,
    borderRadius: Design.radius.card,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Design.color.hairline,
  },
  itemLast: {
    borderBottomWidth: 0,
  },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: Design.radius.menu,
    backgroundColor: Colors.primaryMuted,
    justifyContent: "center",
    alignItems: "center",
    marginRight: Design.space.md,
  },
  itemTextContainer: {
    flex: 1,
  },
  itemTitle: {
    fontSize: 14.5,
    fontWeight: "600",
    color: Colors.text,
    marginBottom: Design.space.xs,
  },
  itemDesc: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 17,
  },
  grantButton: {
    width: "100%",
    backgroundColor: Colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: Design.size.button,
    borderRadius: Design.radius.pill,
    marginBottom: Design.space.sm,
  },
  grantButtonDisabled: {
    opacity: 0.6,
  },

  grantButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.primaryText,
  },
  skipButton: {
    minHeight: Design.size.touch,
    paddingHorizontal: Design.space.base,
    justifyContent: "center",
  },
  skipButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  fairUseFooterText: {
    color: Colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    marginTop: Design.space.sm,
    lineHeight: 16,
    paddingHorizontal: Design.space.sm,
  },
});
