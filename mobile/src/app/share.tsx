import { useState } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useIncomingShare } from "expo-sharing";
import { extractSupportedMediaUrl } from "../utils/sharedUrl";

export default function ShareScreen() {
  const params = useLocalSearchParams<{
    text?: string;
    url?: string;
    fetchUrl?: string;
  }>();
  const { sharedPayloads } = useIncomingShare();
  const [shareId] = useState(() => String(Date.now()));
  const sharedText =
    params.fetchUrl ||
    params.text ||
    params.url ||
    sharedPayloads.find((payload) =>
      payload.shareType === "text" || payload.shareType === "url"
    )?.value;
  const mediaUrl = extractSupportedMediaUrl(sharedText || "");

  return (
    <Redirect
      href={
        mediaUrl
          ? { pathname: "/", params: { fetchUrl: mediaUrl, shareId } }
          : "/"
      }
    />
  );
}
