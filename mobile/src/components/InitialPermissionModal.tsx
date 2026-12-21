import { useEffect } from "react";
import { PermissionService } from "../services/permissionService";

interface InitialPermissionModalProps {
  onComplete?: () => void;
}

/** Requests Android's own permission dialogs once after the app opens. */
export function InitialPermissionModal({ onComplete }: InitialPermissionModalProps) {
  useEffect(() => {
    let active = true;
    PermissionService.hasRequestedInitialPermissions()
      .then(async (requested) => {
        if (!active || requested) return;
        await PermissionService.requestAllPermissions();
        if (active) onComplete?.();
      })
      .catch((error) => console.warn("Permission request failed:", error));
    return () => { active = false; };
  }, [onComplete]);
  return null;
}
