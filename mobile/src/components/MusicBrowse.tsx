import { Design } from "../theme/design";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SearchBar } from "@/components/ui/search-bar";
import { Button } from "@/components/ui/button";
import { ApiService } from "../services/api";

type Song = { id: string; title: string; artist: string; thumbnail: string; url: string };

export function MusicBrowse({ onDownload }: { onDownload: (url: string) => void }) {
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("Hindi songs mix");
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35000);
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setLoading(true);
      setError("");
      setSongs([]);
      setExpanded(false);
      try {
        const base = await ApiService.getBackendUrl();
        const response = await fetch(`${base}/api/music/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Search failed");
        const data = await response.json();
        if (!cancelled) setSongs(Array.isArray(data.songs) ? data.songs : []);
      } catch {
        if (!cancelled) setError("Could not load music. Check your connection and try again.");
      } finally {
        clearTimeout(timeout);
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; clearTimeout(timeout); controller.abort(); };
  }, [term, attempt]);

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.search}>
        <SearchBar style={{ flex: 1 }} variant="filled" placeholder="Search YouTube Music"
          value={query} onChangeText={setQuery} showCancel={false}
          returnKeyType="search" onSubmitEditing={() => { if (query.trim()) setTerm(query.trim()); }} />
        <Button variant="accent" color="#FFC107" size="icon" pill accessibilityLabel="Search music"
          onPress={() => { if (query.trim()) setTerm(query.trim()); }}>
          <Ionicons name="search" size={20} color="#000000" />
        </Button>
      </View>
      <Text style={styles.heading}>Song mixes</Text>
      {loading ? <ActivityIndicator color="#FFC107" /> : error ? (
        <View><Text style={styles.muted}>{error}</Text><Button variant="outline" onPress={() => setAttempt(n => n + 1)}>Retry</Button></View>
      ) : songs.length === 0 ? <Text style={styles.muted}>No songs found.</Text> : (
        <>
          {(expanded ? songs : songs.slice(0, 4)).map(song => (
            <View key={song.id} style={styles.row}>
              <Image source={{ uri: song.thumbnail }} style={styles.thumb} />
              <TouchableOpacity style={{ flex: 1 }} onPress={() => onDownload(song.url)}>
                <Text style={styles.title} numberOfLines={1}>{song.title}</Text>
                <Text style={styles.muted} numberOfLines={1}>{song.artist}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Download ${song.title}`}
                style={styles.action} onPress={() => onDownload(song.url)}>
                <Ionicons name="download-outline" size={22} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          ))}
          {songs.length > 4 && <TouchableOpacity style={styles.action} onPress={() => setExpanded(!expanded)}>
            <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={20} color="#AAAAAA" />
          </TouchableOpacity>}
          <Text style={styles.heading}>Explore songs</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {songs.map(song => (
              <TouchableOpacity key={song.id} style={{ width: 150 }} onPress={() => onDownload(song.url)}>
                <Image source={{ uri: song.thumbnail }} style={styles.cover} />
                <Text style={styles.title} numberOfLines={2}>{song.title}</Text>
                <Text style={styles.muted} numberOfLines={1}>{song.artist}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Design.color.homeCanvas },
  content: { padding: Design.space.lg, gap: 14, paddingBottom: 40 },
  search: { flexDirection: "row", alignItems: "center", gap: 8 },
  heading: { color: "#FFFFFF", fontSize: Design.type.section, fontWeight: "700", marginTop: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: { width: 52, height: 52, borderRadius: 6, backgroundColor: "#292929" },
  cover: { width: 150, height: 150, borderRadius: 8, marginBottom: 8, backgroundColor: "#292929" },
  title: { color: "#FFFFFF", fontSize: 15 },
  muted: { color: "#A1A1A1", fontSize: 13, marginTop: 3 },
  action: { padding: 8, alignItems: "center" },
});
