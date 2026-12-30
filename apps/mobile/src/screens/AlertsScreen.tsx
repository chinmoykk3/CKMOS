import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { fetchNotifications, markNotificationRead, type NotificationItem } from '../api';
import type { MobileSession } from '../storage';
import { COLORS } from '../theme';

export function AlertsScreen({ session }: { session: MobileSession }) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetchNotifications(session);
    if (res.ok) {
      setItems(res.data.data);
      setUnread(res.data.unreadCount);
    } else {
      setError(res.error);
    }
    setLoading(false);
    setRefreshing(false);
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRead(item: NotificationItem) {
    if (item.isRead) return;
    const res = await markNotificationRead(session, item.id);
    if (res.ok) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setUnread((c) => Math.max(0, c - 1));
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}
    >
      <View style={styles.topRow}>
        <Text style={styles.headline}>Notices.</Text>
        <Text style={styles.badge}>{unread} UNREAD</Text>
      </View>

      {error && (
        <View style={styles.warn}><Text style={styles.body}>{error}</Text></View>
      )}
      {loading ? (
        <ActivityIndicator style={{ marginTop: 24 }} color={COLORS.ink} />
      ) : items.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.body}>No notices posted yet.</Text>
        </View>
      ) : items.map((item) => (
        <TouchableOpacity
          key={item.id}
          onPress={() => void handleRead(item)}
          style={[styles.card, !item.isRead && { backgroundColor: COLORS.mint }]}
        >
          <View style={styles.topRow}>
            <Text style={styles.label}>{item.category}</Text>
            <Text style={styles.small}>{item.isRead ? 'Read' : 'Tap to mark read'}</Text>
          </View>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.body}>{item.body}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 18, gap: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headline: { fontSize: 28, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.6 },
  badge: {
    backgroundColor: COLORS.ink,
    color: COLORS.white,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 20,
    padding: 16,
    gap: 6,
  },
  warn: {
    backgroundColor: COLORS.yellow,
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 16,
    padding: 12,
  },
  label: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, color: COLORS.ink },
  title: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  body: { fontSize: 14, lineHeight: 20, color: COLORS.ink },
  small: { fontSize: 11, color: COLORS.ink, opacity: 0.7 },
});
