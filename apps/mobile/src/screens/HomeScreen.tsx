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
  decideApproval,
  fetchApprovals,
  fetchAssignments,
  fetchAttendanceSessions,
  fetchMyInvoices,
  fetchMyResults,
  fetchStudentProfile,
  type ApprovalRow,
  type AssignmentRow,
  type AttendanceSessionRow,
  type FeeInvoice,
  type PublishedResult,
  type StudentProfile,
} from '../api';
import type { MobileSession } from '../storage';
import { COLORS, formatPaiseInr } from '../theme';

export function HomeScreen({ session }: { session: MobileSession }) {
  const isStudent = session.portal === 'student';
  const isHod = Boolean(session.user.isHod || session.user.roles.includes('HOD'));

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Student state
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [invoices, setInvoices] = useState<FeeInvoice[]>([]);
  const [results, setResults] = useState<PublishedResult[]>([]);

  // Faculty / HOD state
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [sessions, setSessions] = useState<AttendanceSessionRow[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);

  const load = useCallback(async () => {
    setError(null);
    if (isStudent && session.user.studentId) {
      const [pRes, iRes, rRes] = await Promise.all([
        fetchStudentProfile(session, session.user.studentId),
        fetchMyInvoices(session),
        fetchMyResults(session),
      ]);
      if (pRes.ok) setProfile(pRes.data);
      else setError(pRes.error);
      if (iRes.ok) setInvoices(iRes.data.data);
      if (rRes.ok) setResults(rRes.data);
    } else {
      const [aRes, sRes, apRes] = await Promise.all([
        fetchAssignments(session),
        fetchAttendanceSessions(session),
        isHod ? fetchApprovals(session) : Promise.resolve({ ok: true as const, data: [] as ApprovalRow[] }),
      ]);
      if (aRes.ok) setAssignments(aRes.data);
      else setError(aRes.error);
      if (sRes.ok) setSessions(sRes.data.data);
      if (apRes.ok) setApprovals(apRes.data);
    }
    setLoading(false);
    setRefreshing(false);
  }, [session, isStudent, isHod]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleApproval(id: string, decision: 'APPROVED' | 'REJECTED') {
    const res = await decideApproval(session, id, decision);
    if (res.ok) {
      setApprovals((prev) => prev.filter((a) => a.id !== id));
    } else {
      setError(res.error);
    }
  }

  const outstandingPaise = invoices.reduce((sum, inv) => sum + BigInt(inv.balancePaise || '0'), 0n);
  const currency = invoices[0]?.currency || 'INR';
  const lowAtt = profile?.attendancePercent !== null && profile?.attendancePercent !== undefined && profile.attendancePercent < 75;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}
    >
      <Text style={styles.headline}>
        Hi, {session.user.displayName.split(' ')[0]}.
      </Text>
      <Text style={styles.meta}>
        {isStudent
          ? `${session.user.registrationNumber ?? ''} · ${session.user.departmentCode ?? ''}`
          : isHod
            ? `HOD · ${session.user.departmentCode ?? 'Department'} scope`
            : `Faculty · Assigned subjects only`}
      </Text>

      {error && (
        <View style={styles.warnCard}>
          <Text style={styles.body}>{error}</Text>
        </View>
      )}

      {loading ? (
        <ActivityIndicator style={{ marginTop: 24 }} color={COLORS.ink} />
      ) : isStudent ? (
        <>
          <View style={styles.row}>
            <View style={[styles.card, styles.half, { backgroundColor: lowAtt ? COLORS.yellow : COLORS.mint }]}>
              <Text style={styles.label}>ATTENDANCE</Text>
              <Text style={styles.bigNum}>
                {profile?.attendancePercent !== null && profile?.attendancePercent !== undefined
                  ? `${profile.attendancePercent.toFixed(1)}%`
                  : '—'}
              </Text>
              <Text style={styles.small}>{lowAtt ? 'Below minimum' : 'On track'}</Text>
            </View>
            <View style={[styles.card, styles.half, styles.cardDark]}>
              <Text style={[styles.label, { color: COLORS.ivory }]}>FEES DUE</Text>
              <Text style={[styles.bigNum, { color: COLORS.white, fontSize: 22 }]}>
                {formatPaiseInr(outstandingPaise, currency)}
              </Text>
              <Text style={[styles.small, { color: COLORS.ivory }]}>
                {invoices.length} invoice(s)
              </Text>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>PUBLISHED RESULTS ({results.length})</Text>
            {results.length === 0 ? (
              <Text style={styles.body}>No published exam results yet.</Text>
            ) : results.map((r) => (
              <View key={r.examId} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{r.courseCode} · {r.title}</Text>
                  <Text style={styles.small}>{r.examDate}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.rowTitle}>{r.marksObtained}/{r.maxMarks}</Text>
                  <Text style={[styles.badge, { backgroundColor: r.letterGrade === 'F' ? COLORS.yellow : COLORS.mint }]}>
                    {r.letterGrade}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>FEE INVOICES</Text>
            {invoices.length === 0 ? (
              <Text style={styles.body}>No fee invoices issued yet.</Text>
            ) : invoices.map((inv) => (
              <View key={inv.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{inv.invoiceNo}</Text>
                  <Text style={styles.small}>{inv.feeHeadCode} · Due {inv.dueDate}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.rowTitle}>{inv.displayBalance}</Text>
                  <Text style={[styles.badge, { backgroundColor: inv.status === 'PAID' ? COLORS.mint : COLORS.yellow }]}>
                    {inv.status}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </>
      ) : (
        <>
          <View style={styles.row}>
            <View style={[styles.card, styles.half, { backgroundColor: COLORS.mint }]}>
              <Text style={styles.label}>{isHod ? 'DEPT SUBJECTS' : 'MY SUBJECTS'}</Text>
              <Text style={styles.bigNum}>{assignments.length}</Text>
              <Text style={styles.small}>Assigned offerings</Text>
            </View>
            <View style={[styles.card, styles.half, styles.cardDark]}>
              <Text style={[styles.label, { color: COLORS.ivory }]}>SESSIONS</Text>
              <Text style={[styles.bigNum, { color: COLORS.white }]}>{sessions.length}</Text>
              <Text style={[styles.small, { color: COLORS.ivory }]}>Recent batches</Text>
            </View>
          </View>

          {isHod && (
            <View style={styles.card}>
              <Text style={styles.label}>PENDING HOD APPROVALS ({approvals.length})</Text>
              {approvals.length === 0 ? (
                <Text style={styles.body}>No pending department approvals.</Text>
              ) : approvals.map((a) => (
                <View key={a.id} style={styles.approvalItem}>
                  <Text style={styles.rowTitle}>{a.subject}</Text>
                  <View style={styles.btnRow}>
                    <TouchableOpacity
                      onPress={() => void handleApproval(a.id, 'APPROVED')}
                      style={[styles.miniBtn, { backgroundColor: COLORS.ink }]}
                    >
                      <Text style={{ color: COLORS.white, fontWeight: '600', fontSize: 12 }}>Approve</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => void handleApproval(a.id, 'REJECTED')}
                      style={[styles.miniBtn, { backgroundColor: COLORS.yellow, borderWidth: 1, borderColor: COLORS.ink }]}
                    >
                      <Text style={{ color: COLORS.ink, fontWeight: '600', fontSize: 12 }}>Reject</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.label}>ASSIGNED SUBJECTS</Text>
            {assignments.length === 0 ? (
              <Text style={styles.body}>No subjects assigned yet. Ask your HOD or Admin.</Text>
            ) : assignments.map((a) => (
              <View key={a.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{a.courseCode} · {a.courseTitle}</Text>
                  <Text style={styles.small}>{a.departmentCode} · Section {a.sectionCode}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>RECENT ATTENDANCE SESSIONS</Text>
            {sessions.length === 0 ? (
              <Text style={styles.body}>No attendance sessions recorded for your scope.</Text>
            ) : sessions.slice(0, 6).map((s) => (
              <View key={s.id} style={styles.listRow}>
                <View>
                  <Text style={styles.rowTitle}>{s.sessionDate} · Slot {s.slotNumber}</Text>
                  <Text style={styles.small}>{s.presentCount}/{s.totalCount} present</Text>
                </View>
                <Text style={[styles.badge, { backgroundColor: s.attendancePercent < 75 ? COLORS.yellow : COLORS.mint }]}>
                  {s.attendancePercent.toFixed(0)}%
                </Text>
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 18, gap: 14 },
  headline: { fontSize: 30, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.7 },
  meta: { fontSize: 12, color: COLORS.ink, opacity: 0.72, marginTop: -8 },
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 20,
    padding: 16,
    gap: 8,
  },
  cardDark: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  warnCard: {
    backgroundColor: COLORS.yellow,
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 16,
    padding: 12,
  },
  label: { fontSize: 10, fontWeight: '700', letterSpacing: 1.3, color: COLORS.ink },
  bigNum: { fontSize: 28, fontWeight: '700', color: COLORS.ink },
  body: { fontSize: 14, lineHeight: 20, color: COLORS.ink },
  small: { fontSize: 12, color: COLORS.ink, opacity: 0.72 },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.grey,
  },
  rowTitle: { fontSize: 14, fontWeight: '600', color: COLORS.ink },
  badge: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.ink,
    overflow: 'hidden',
  },
  approvalItem: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.grey,
    gap: 8,
  },
  btnRow: { flexDirection: 'row', gap: 8 },
  miniBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
});
