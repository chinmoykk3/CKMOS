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
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '../api';
import type { MobileSession } from '../storage';
import { COLORS } from '../theme';

const CATEGORIES = ['ALL', 'NOTICE', 'ATTENDANCE', 'FINANCE', 'EXAMINATION', 'WORKFLOW', 'SYSTEM'] as const;

export function AlertsScreen({
  session,
  onUnreadChange,
}: {
  session: MobileSession;
  onUnreadChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [category, setCategory] = useState<string>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAll, setBusyAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetchNotifications(session, {
      unreadOnly,
      category: category === 'ALL' ? undefined : category,
    });
    if (res.ok) {
      setItems(res.data.data);
      setUnread(res.data.unreadCount);
      onUnreadChange?.(res.data.unreadCount);
    } else {
      setError(res.error);
    }
    setLoading(false);
    setRefreshing(false);
  }, [session, category, unreadOnly, onUnreadChange]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRead(item: NotificationItem) {
    if (item.isRead) return;
    const res = await markNotificationRead(session, item.id);
    if (res.ok) {
      setItems((prev) =>
        unreadOnly
          ? prev.filter((n) => n.id !== item.id)
          : prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      );
      setUnread((c) => {
        const next = Math.max(0, c - 1);
        onUnreadChange?.(next);
        return next;
      });
    }
  }

  async function handleMarkAllRead() {
    setBusyAll(true);
    setError(null);
    const res = await markAllNotificationsRead(session);
    setBusyAll(false);
    if (res.ok) {
      setUnread(0);
      onUnreadChange?.(0);
      setItems((prev) => (unreadOnly ? [] : prev.map((n) => ({ ...n, isRead: true }))));
    } else {
      setError(res.error);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
        />
      }
    >
      <View style={styles.topRow}>
        <Text style={styles.headline}>Notices.</Text>
        <Text style={styles.badge}>{unread} UNREAD</Text>
      </View>

      <View style={styles.actionRow}>
        <TouchableOpacity
          onPress={() => setUnreadOnly((prev) => !prev)}
          style={[styles.chip, unreadOnly && styles.chipActive]}
          accessibilityRole="button"
        >
          <Text style={[styles.chipText, unreadOnly && styles.chipTextActive]}>
            {unreadOnly ? 'Showing unread' : 'Unread only'}
          </Text>
        </TouchableOpacity>
        {unread > 0 && (
          <TouchableOpacity
            onPress={() => void handleMarkAllRead()}
            disabled={busyAll}
            style={styles.markAllBtn}
            accessibilityRole="button"
          >
            <Text style={styles.markAllText}>
              {busyAll ? 'Marking…' : 'Mark all read'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipScroll}
      >
        {CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <TouchableOpacity
              key={cat}
              onPress={() => setCategory(cat)}
              style={[styles.chip, active && styles.chipActive]}
              accessibilityRole="button"
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {error && (
        <View style={styles.warn}>
          <Text style={styles.body}>{error}</Text>
        </View>
      )}
      {loading ? (
        <ActivityIndicator style={{ marginTop: 24 }} color={COLORS.ink} />
      ) : items.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.body}>
            {unreadOnly || category !== 'ALL'
              ? 'No notices matched this filter.'
              : 'No notices posted yet.'}
          </Text>
        </View>
      ) : (
        items.map((item) => (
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
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 18, gap: 12, paddingBottom: 28 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  chipScroll: { gap: 8, paddingVertical: 2 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.grey,
    backgroundColor: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  chipText: { fontSize: 11, fontWeight: '700', color: COLORS.ink },
  chipTextActive: { color: COLORS.white },
  markAllBtn: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.ink,
    backgroundColor: COLORS.yellow,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  markAllText: { fontSize: 11, fontWeight: '700', color: COLORS.ink },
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
