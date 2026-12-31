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
  fetchCampusEvents,
  fetchCourseworkAssignments,
  fetchMyGrievances,
  fetchMyIdCards,
  fetchMyLibraryLoans,
  fetchPlacementDrives,
  toggleEventRsvp,
  type MobileCampusEvent,
  type MobileGrievance,
  type MobileIdCard,
  type MobileLibraryLoan,
  type MobileLmsAssignment,
  type MobilePlacementDrive,
} from '../api';
import type { MobileSession } from '../storage';
import { COLORS } from '../theme';

function cardBand(holderType: MobileIdCard['holderType']) {
  if (holderType === 'STUDENT') return { bg: COLORS.yellow, fg: COLORS.ink };
  if (holderType === 'FACULTY') return { bg: COLORS.mint, fg: COLORS.ink };
  return { bg: COLORS.ink, fg: COLORS.white };
}

export function CampusScreen({ session }: { session: MobileSession }) {
  const [institution, setInstitution] = useState('CKMOS University');
  const [idCard, setIdCard] = useState<MobileIdCard | null>(null);
  const [assignments, setAssignments] = useState<MobileLmsAssignment[]>([]);
  const [events, setEvents] = useState<MobileCampusEvent[]>([]);
  const [loans, setLoans] = useState<MobileLibraryLoan[]>([]);
  const [grievances, setGrievances] = useState<MobileGrievance[]>([]);
  const [drives, setDrives] = useState<MobilePlacementDrive[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [icRes, asRes, evRes, lnRes, grRes, plRes] = await Promise.all([
      fetchMyIdCards(session),
      fetchCourseworkAssignments(session),
      fetchCampusEvents(session),
      fetchMyLibraryLoans(session),
      fetchMyGrievances(session),
      fetchPlacementDrives(session),
    ]);
    if (icRes.ok) {
      setInstitution(icRes.data.institutionName || 'CKMOS University');
      setIdCard(icRes.data.data.find((c) => c.status === 'ACTIVE') || icRes.data.data[0] || null);
    }
    if (asRes.ok) setAssignments(asRes.data.data);
    if (evRes.ok) setEvents(evRes.data.data);
    if (lnRes.ok) setLoans(lnRes.data.data);
    if (grRes.ok) setGrievances(grRes.data.data);
    if (plRes.ok) setDrives(plRes.data.data);
    setLoading(false);
    setRefreshing(false);
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRsvp(id: string) {
    const res = await toggleEventRsvp(session, id);
    if (res.ok) {
      setEvents((prev) =>
        prev.map((e) =>
          e.id === id ? { ...e, myRsvp: res.data.rsvped, rsvpCount: res.data.rsvpCount } : e,
        ),
      );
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
      <Text style={styles.headline}>Campus hub.</Text>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 24 }} color={COLORS.ink} />
      ) : (
        <>
          {/* Digital ID Card */}
          {idCard ? (
            <View style={styles.idCard}>
              <View style={[styles.idBand, { backgroundColor: cardBand(idCard.holderType).bg }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.idInst, { color: cardBand(idCard.holderType).fg }]}>
                    {institution.toUpperCase()}
                  </Text>
                  <Text style={[styles.idRole, { color: cardBand(idCard.holderType).fg }]}>
                    {idCard.holderType} ID CARD
                  </Text>
                </View>
                <Text style={[styles.idBadge, { color: cardBand(idCard.holderType).fg }]}>CK</Text>
              </View>
              <View style={styles.idBody}>
                <Text style={styles.idName}>{idCard.holderName}</Text>
                <Text style={styles.small}>{idCard.designationOrProgramme}</Text>
                <View style={styles.idGrid}>
                  <Text style={styles.mono}>ID: {idCard.holderCode}</Text>
                  <Text style={styles.mono}>DEPT: {idCard.departmentCode}</Text>
                  <Text style={styles.mono}>NO: {idCard.cardNumber}</Text>
                  <Text style={styles.mono}>VALID: {idCard.validUntil}</Text>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.label}>DIGITAL ID CARD</Text>
              <Text style={styles.small}>No active ID card issued yet. Contact admin.</Text>
            </View>
          )}

          {/* Events & RSVP */}
          <View style={styles.card}>
            <Text style={styles.label}>UPCOMING EVENTS ({events.length})</Text>
            {events.length === 0 ? (
              <Text style={styles.small}>No events scheduled.</Text>
            ) : (
              events.slice(0, 5).map((ev) => (
                <View key={ev.id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{ev.title}</Text>
                    <Text style={styles.small}>
                      {ev.startDate} · {ev.eventType} · {ev.rsvpCount} going
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => void handleRsvp(ev.id)}
                    style={[styles.rsvpBtn, ev.myRsvp && styles.rsvpBtnActive]}
                  >
                    <Text style={[styles.rsvpText, ev.myRsvp && { color: COLORS.ink }]}>
                      {ev.myRsvp ? 'Going ✓' : 'RSVP'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          {/* LMS Assignments */}
          <View style={styles.card}>
            <Text style={styles.label}>ASSIGNMENTS ({assignments.length})</Text>
            {assignments.length === 0 ? (
              <Text style={styles.small}>No coursework posted yet.</Text>
            ) : (
              assignments.slice(0, 5).map((a) => (
                <View key={a.id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{a.title}</Text>
                    <Text style={styles.small}>
                      {a.courseCode} · Due {a.dueDate} · {a.maxMarks} marks
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>

          {/* Library Loans */}
          <View style={styles.card}>
            <Text style={styles.label}>LIBRARY LOANS ({loans.length})</Text>
            {loans.length === 0 ? (
              <Text style={styles.small}>No books borrowed.</Text>
            ) : (
              loans.slice(0, 5).map((l) => (
                <View key={l.id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{l.bookTitle}</Text>
                    <Text style={styles.small}>
                      Due {l.dueDate} · {l.status} · Fine {l.displayFine}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>

          {/* Placements */}
          <View style={styles.card}>
            <Text style={styles.label}>PLACEMENT DRIVES ({drives.length})</Text>
            {drives.length === 0 ? (
              <Text style={styles.small}>No drives posted yet.</Text>
            ) : (
              drives.slice(0, 5).map((d) => (
                <View key={d.id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>
                      {d.companyName} — {d.roleTitle}
                    </Text>
                    <Text style={styles.small}>
                      {d.displayPackage} · {d.driveDate} · {d.status}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>

          {/* Grievances */}
          <View style={styles.card}>
            <Text style={styles.label}>MY GRIEVANCES ({grievances.length})</Text>
            {grievances.length === 0 ? (
              <Text style={styles.small}>No open support tickets.</Text>
            ) : (
              grievances.slice(0, 5).map((g) => (
                <View key={g.id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{g.subject}</Text>
                    <Text style={styles.small}>
                      {g.ticketNo} · {g.category} · {g.status}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 18, gap: 14 },
  headline: { fontSize: 28, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.6 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.3, color: COLORS.ink, marginBottom: 4 },
  small: { fontSize: 12, color: '#5D605D', marginTop: 2 },
  mono: { fontSize: 11, fontWeight: '600', color: COLORS.ink },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 20,
    padding: 16,
    gap: 8,
  },
  idCard: {
    backgroundColor: COLORS.white,
    borderWidth: 2,
    borderColor: COLORS.ink,
    borderRadius: 20,
    overflow: 'hidden',
  },
  idBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: COLORS.ink,
  },
  idInst: { fontSize: 10, fontWeight: '600', letterSpacing: 1, opacity: 0.85 },
  idRole: { fontSize: 16, fontWeight: '700', marginTop: 2 },
  idBadge: { fontSize: 16, fontWeight: '800' },
  idBody: { padding: 16, gap: 6 },
  idName: { fontSize: 20, fontWeight: '700', color: COLORS.ink },
  idGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    backgroundColor: COLORS.ivory,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 12,
    padding: 10,
    marginTop: 6,
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.grey,
  },
  rowTitle: { fontSize: 14, fontWeight: '600', color: COLORS.ink },
  rsvpBtn: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  rsvpBtnActive: {
    backgroundColor: COLORS.mint,
    borderWidth: 1,
    borderColor: COLORS.ink,
  },
  rsvpText: { fontSize: 11, fontWeight: '700', color: COLORS.white },
});
