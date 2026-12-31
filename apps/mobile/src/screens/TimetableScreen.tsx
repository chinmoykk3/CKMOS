import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { fetchTimetable, type TimetableSlot } from '../api';
import type { MobileSession } from '../storage';
import { COLORS, DAY_LABELS } from '../theme';

type DayFilter = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const CARD_TONES = [COLORS.mint, COLORS.yellow, COLORS.ivory] as const;

function slotTone(courseCode: string): string {
  let hash = 0;
  for (let i = 0; i < courseCode.length; i += 1) {
    hash = (hash * 31 + courseCode.charCodeAt(i)) >>> 0;
  }
  return CARD_TONES[hash % CARD_TONES.length];
}

function getTodayIsoDay(): DayFilter {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  if (jsDay >= 1 && jsDay <= 6) return jsDay as DayFilter;
  return 0;
}

export function TimetableScreen({ session }: { session: MobileSession }) {
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [selectedDay, setSelectedDay] = useState<DayFilter>(0);
  const [didAutoSelectDay, setDidAutoSelectDay] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedRoom, setSelectedRoom] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetchTimetable(session);
    if (res.ok) {
      setSlots(res.data);
      if (!didAutoSelectDay) {
        const today = getTodayIsoDay();
        if (today > 0 && res.data.some((s) => s.dayOfWeek === today)) {
          setSelectedDay(today);
        }
        setDidAutoSelectDay(true);
      }
    } else {
      setError(res.error);
    }
    setLoading(false);
    setRefreshing(false);
  }, [session, didAutoSelectDay]);

  useEffect(() => {
    void load();
  }, [load]);

  const rooms = useMemo(() => {
    const set = new Set<string>();
    slots.forEach((s) => set.add(s.room));
    return Array.from(set).sort();
  }, [slots]);

  const dayCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    slots.forEach((s) => {
      counts[s.dayOfWeek] = (counts[s.dayOfWeek] ?? 0) + 1;
    });
    return counts;
  }, [slots]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return slots.filter((s) => {
      if (selectedDay > 0 && s.dayOfWeek !== selectedDay) return false;
      if (selectedRoom && s.room !== selectedRoom) return false;
      if (!q) return true;
      return (
        s.courseCode.toLowerCase().includes(q) ||
        s.courseTitle.toLowerCase().includes(q) ||
        s.room.toLowerCase().includes(q) ||
        s.sectionCode.toLowerCase().includes(q) ||
        s.facultyName.toLowerCase().includes(q)
      );
    });
  }, [slots, selectedDay, selectedRoom, query]);

  const grouped = useMemo(
    () =>
      [1, 2, 3, 4, 5, 6]
        .map((day) => ({
          day,
          items: filtered
            .filter((s) => s.dayOfWeek === day)
            .sort((a, b) => a.startTime.localeCompare(b.startTime)),
        }))
        .filter((g) => g.items.length > 0),
    [filtered],
  );

  const uniqueCourses = useMemo(
    () => new Set(filtered.map((s) => `${s.courseCode}::${s.sectionCode}`)).size,
    [filtered],
  );

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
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
      <View style={styles.headerRow}>
        <Text style={styles.headline}>Weekly timetable.</Text>
        <Text style={styles.countBadge}>
          {filtered.length} class{filtered.length === 1 ? '' : 'es'}
        </Text>
      </View>

      {!loading && slots.length > 0 && (
        <View style={styles.summaryRow}>
          <View style={[styles.statPill, { backgroundColor: COLORS.ink }]}>
            <Text style={[styles.statValue, { color: COLORS.white }]}>{filtered.length}</Text>
            <Text style={[styles.statLabel, { color: COLORS.mint }]}>SESSIONS</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: COLORS.mint }]}>
            <Text style={styles.statValue}>{uniqueCourses}</Text>
            <Text style={styles.statLabel}>SUBJECTS</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: COLORS.yellow }]}>
            <Text style={styles.statValue}>{rooms.length}</Text>
            <Text style={styles.statLabel}>ROOMS</Text>
          </View>
        </View>
      )}

      {/* Day tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        <TouchableOpacity
          onPress={() => setSelectedDay(0)}
          style={[styles.chip, selectedDay === 0 && styles.chipActive]}
          accessibilityRole="button"
        >
          <Text style={[styles.chipText, selectedDay === 0 && styles.chipTextActive]}>
            All ({slots.length})
          </Text>
        </TouchableOpacity>
        {([1, 2, 3, 4, 5, 6] as DayFilter[]).map((day) => {
          const active = selectedDay === day;
          const count = dayCounts[day] ?? 0;
          return (
            <TouchableOpacity
              key={day}
              onPress={() => setSelectedDay(day)}
              style={[styles.chip, active && styles.chipActive]}
              accessibilityRole="button"
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {DAY_LABELS[day] ?? `D${day}`} ({count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Search + room filter chips */}
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search course, faculty, or room…"
        placeholderTextColor="#6d716f"
        style={styles.searchInput}
        autoCorrect={false}
        clearButtonMode="while-editing"
      />

      {rooms.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          <TouchableOpacity
            onPress={() => setSelectedRoom('')}
            style={[styles.roomChip, !selectedRoom && styles.roomChipActive]}
          >
            <Text style={[styles.roomChipText, !selectedRoom && styles.roomChipTextActive]}>
              All rooms
            </Text>
          </TouchableOpacity>
          {rooms.map((room) => {
            const active = selectedRoom === room;
            return (
              <TouchableOpacity
                key={room}
                onPress={() => setSelectedRoom(active ? '' : room)}
                style={[styles.roomChip, active && styles.roomChipActive]}
              >
                <Text style={[styles.roomChipText, active && styles.roomChipTextActive]}>
                  {room}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {error && (
        <View style={styles.warn}>
          <Text style={styles.body}>{error}</Text>
        </View>
      )}

      {loading ? (
        <ActivityIndicator style={{ marginTop: 24 }} color={COLORS.ink} />
      ) : grouped.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.body}>
            {slots.length === 0
              ? 'No timetable slots found for your scope yet.'
              : 'No classes matched this day or search filter.'}
          </Text>
          {(selectedDay > 0 || selectedRoom || query) && (
            <TouchableOpacity
              onPress={() => {
                setSelectedDay(0);
                setSelectedRoom('');
                setQuery('');
              }}
              style={[styles.chip, styles.chipActive, { alignSelf: 'flex-start', marginTop: 4 }]}
            >
              <Text style={[styles.chipText, styles.chipTextActive]}>Clear filters</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        grouped.map((g) => (
          <View key={g.day} style={styles.card}>
            <View style={styles.dayHead}>
              <Text style={styles.label}>{DAY_LABELS[g.day]?.toUpperCase() || `DAY ${g.day}`}</Text>
              <Text style={styles.dayCount}>{g.items.length} slot{g.items.length === 1 ? '' : 's'}</Text>
            </View>
            {g.items.map((slot) => (
              <View
                key={slot.id}
                style={[styles.slotCard, { backgroundColor: slotTone(slot.courseCode) }]}
              >
                <View style={styles.slotTop}>
                  <Text style={styles.time}>
                    {slot.startTime}–{slot.endTime}
                  </Text>
                  <View style={styles.roomBadge}>
                    <Text style={styles.roomBadgeText}>{slot.room}</Text>
                  </View>
                </View>
                <Text style={styles.title}>
                  {slot.courseCode} · {slot.courseTitle}
                </Text>
                <Text style={styles.small}>
                  Sec {slot.sectionCode} · {slot.facultyName}
                </Text>
              </View>
            ))}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 18, gap: 12, paddingBottom: 32 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 10,
  },
  headline: { fontSize: 28, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.6 },
  countBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  summaryRow: { flexDirection: 'row', gap: 10 },
  statPill: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.ink,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  statValue: { fontSize: 20, fontWeight: '700', color: COLORS.ink },
  statLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.1, color: COLORS.ink },
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.grey,
    backgroundColor: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  chipText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  chipTextActive: { color: COLORS.white },
  roomChip: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.grey,
    backgroundColor: COLORS.ivory,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  roomChipActive: {
    backgroundColor: COLORS.mint,
    borderColor: COLORS.ink,
  },
  roomChipText: { fontSize: 11, fontWeight: '600', color: COLORS.ink },
  roomChipTextActive: { fontWeight: '700' },
  searchInput: {
    borderWidth: 1,
    borderColor: COLORS.ink,
    backgroundColor: COLORS.white,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.ink,
  },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 20,
    padding: 16,
    gap: 10,
  },
  dayHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dayCount: { fontSize: 11, fontWeight: '600', color: COLORS.ink, opacity: 0.65 },
  warn: {
    backgroundColor: COLORS.yellow,
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 16,
    padding: 12,
  },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.3, color: COLORS.ink },
  slotCard: {
    borderWidth: 1.25,
    borderColor: COLORS.ink,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  slotTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  roomBadge: {
    backgroundColor: COLORS.ink,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  roomBadgeText: { fontSize: 11, fontWeight: '700', color: COLORS.white },
  time: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  title: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  small: { fontSize: 12, color: COLORS.ink, opacity: 0.78 },
  body: { fontSize: 14, color: COLORS.ink },
});
