import React from "react";
import { Redirect, useLocalSearchParams } from "expo-router";

export default function ShareScreen() {
  const params = useLocalSearchParams<{
    text?: string;
    url?: string;
    fetchUrl?: string;
  }>();

  const sharedText = params.fetchUrl || params.text || params.url || "";

  return (
    <Redirect
      href={{
        pathname: "/",
        params: { fetchUrl: sharedText },
      }}
    />
  );
}
