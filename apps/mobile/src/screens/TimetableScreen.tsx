import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchTimetable, type TimetableSlot } from '../api';
import type { MobileSession } from '../storage';
import { COLORS, DAY_LABELS } from '../theme';

export function TimetableScreen({ session }: { session: MobileSession }) {
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetchTimetable(session);
    if (res.ok) setSlots(res.data);
    else setError(res.error);
    setLoading(false);
    setRefreshing(false);
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = [1, 2, 3, 4, 5, 6]
    .map((day) => ({ day, items: slots.filter((s) => s.dayOfWeek === day) }))
    .filter((g) => g.items.length > 0);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}
    >
      <Text style={styles.headline}>Weekly timetable.</Text>
      {error && (
        <View style={styles.warn}><Text style={styles.body}>{error}</Text></View>
      )}
      {loading ? (
        <ActivityIndicator style={{ marginTop: 24 }} color={COLORS.ink} />
      ) : grouped.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.body}>No timetable slots found for your scope yet.</Text>
        </View>
      ) : grouped.map((g) => (
        <View key={g.day} style={styles.card}>
          <Text style={styles.label}>{DAY_LABELS[g.day]?.toUpperCase() || `DAY ${g.day}`}</Text>
          {g.items.map((slot) => (
            <View key={slot.id} style={styles.slotRow}>
              <Text style={styles.time}>{slot.startTime}–{slot.endTime}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{slot.courseCode} · {slot.courseTitle}</Text>
                <Text style={styles.small}>Room {slot.room} · {slot.sectionCode} · {slot.facultyName}</Text>
              </View>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 18, gap: 14 },
  headline: { fontSize: 28, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.6 },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 20,
    padding: 16,
    gap: 10,
  },
  warn: {
    backgroundColor: COLORS.yellow,
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 16,
    padding: 12,
  },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.3, color: COLORS.ink },
  slotRow: {
    flexDirection: 'row',
    gap: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.grey,
    alignItems: 'center',
  },
  time: { fontSize: 12, fontWeight: '700', color: COLORS.ink, width: 78 },
  title: { fontSize: 14, fontWeight: '600', color: COLORS.ink },
  small: { fontSize: 12, color: COLORS.ink, opacity: 0.72 },
  body: { fontSize: 14, color: COLORS.ink },
});
