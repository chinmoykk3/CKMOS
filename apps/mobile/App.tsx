import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { detectDefaultApiBaseUrl } from './src/host';
import { AlertsScreen } from './src/screens/AlertsScreen';
import { AssistantScreen } from './src/screens/AssistantScreen';
import { CampusScreen } from './src/screens/CampusScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { TimetableScreen } from './src/screens/TimetableScreen';
import { clearSession, loadSession, saveSession, type MobileSession } from './src/storage';
import { COLORS } from './src/theme';

type Tab = 'Home' | 'Campus' | 'Timetable' | 'Alerts' | 'Ask' | 'Profile';

const BOTTOM_TABS: Array<{ key: Tab; label: string }> = [
  { key: 'Home', label: 'Home' },
  { key: 'Campus', label: 'Campus' },
  { key: 'Timetable', label: 'Classes' },
  { key: 'Alerts', label: 'Alerts' },
  { key: 'Ask', label: 'Ask' },
];
const DEFAULT_API_BASE_URL = detectDefaultApiBaseUrl();

export default function App() {
  const [session, setSession] = useState<MobileSession | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<Tab>('Home');

  useEffect(() => {
    let active = true;
    void loadSession().then((saved) => {
      if (active) {
        setSession(saved);
        setBooting(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleSignedIn(next: MobileSession) {
    await saveSession(next);
    setSession(next);
    setTab('Home');
  }

  async function handleSignOut() {
    await clearSession();
    setSession(null);
    setTab('Home');
  }

  if (booting) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.ink} />
          <Text style={[styles.label, { marginTop: 12 }]}>RESTORING SESSION</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={styles.container}>
        <LoginScreen
          defaultApiBaseUrl={DEFAULT_API_BASE_URL}
          onSignedIn={(next) => void handleSignedIn(next)}
        />
      </SafeAreaView>
    );
  }

  const isHod = Boolean(session.user.isHod || session.user.roles.includes('HOD'));
  const roleLabel =
    session.portal === 'student' ? 'STUDENT' : isHod ? 'HOD' : 'FACULTY';
  const roleBadgeBg =
    session.portal === 'student' ? COLORS.yellow : COLORS.mint;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={styles.label}>CKMOS MOBILE · {tab.toUpperCase()}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              onPress={() => setTab('Profile')}
              style={[styles.rolePill, { backgroundColor: roleBadgeBg }]}
              accessibilityRole="button"
              accessibilityLabel="Open profile"
            >
              <Text style={styles.rolePillText}>{roleLabel} · ME</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <View style={styles.screenArea}>
        {tab === 'Home' && <HomeScreen session={session} />}
        {tab === 'Campus' && <CampusScreen session={session} />}
        {tab === 'Timetable' && <TimetableScreen session={session} />}
        {tab === 'Alerts' && <AlertsScreen session={session} />}
        {tab === 'Ask' && <AssistantScreen session={session} />}
        {tab === 'Profile' && (
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.headline}>Your profile.</Text>

            <View style={[styles.card, styles.cardDark]}>
              <Text style={[styles.label, { color: COLORS.ivory }]}>
                SIGNED IN AS · {roleLabel}
              </Text>
              <Text style={[styles.statTitle, { color: COLORS.white }]}>
                {session.user.displayName}
              </Text>
              <Text style={[styles.body, { color: COLORS.ivory }]}>
                {session.user.email}
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.label}>ACCOUNT &amp; SCOPE</Text>
              <View style={styles.metaRow}>
                <Text style={styles.metaKey}>Tenant</Text>
                <Text style={styles.metaVal}>{session.tenantSlug}</Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaKey}>Roles</Text>
                <Text style={styles.metaVal}>{session.user.roles.join(', ')}</Text>
              </View>
              {session.user.registrationNumber ? (
                <View style={styles.metaRow}>
                  <Text style={styles.metaKey}>Reg No.</Text>
                  <Text style={styles.metaVal}>{session.user.registrationNumber}</Text>
                </View>
              ) : null}
              {session.user.departmentCode ? (
                <View style={styles.metaRow}>
                  <Text style={styles.metaKey}>Department</Text>
                  <Text style={styles.metaVal}>{session.user.departmentCode}</Text>
                </View>
              ) : null}
              <View style={[styles.metaRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.metaKey}>API Base</Text>
                <Text style={[styles.metaVal, { fontSize: 11 }]}>
                  {session.apiBaseUrl}
                </Text>
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: COLORS.mint }]}>
              <Text style={styles.label}>SECURITY</Text>
              <Text style={styles.body}>
                Tokens are stored via platform Keychain/Keystore when expo-secure-store is installed (in-memory fallback otherwise). Use system-browser OIDC PKCE via Keycloak before production rollout.
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => void handleSignOut()}
              style={styles.signOutBtn}
              accessibilityRole="button"
            >
              <Text style={styles.signOutText}>Sign out</Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>

      <View style={styles.tabBar}>
        {BOTTOM_TABS.map((item) => {
          const active = tab === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.tabText, active && { color: COLORS.white }]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.ivory,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  screenArea: { flex: 1 },
  header: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.grey,
    backgroundColor: COLORS.ivory,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rolePill: {
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  rolePillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.ink,
  },
  content: { padding: 18, gap: 14 },
  headline: { fontSize: 28, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.6 },
  label: { fontSize: 11, fontWeight: '600', letterSpacing: 1.4, color: COLORS.ink },
  statTitle: { fontSize: 24, fontWeight: '700', marginTop: 6 },
  body: { fontSize: 14, lineHeight: 20, color: COLORS.ink, marginTop: 6 },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 20,
    padding: 18,
  },
  cardDark: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.grey,
    gap: 12,
  },
  metaKey: { fontSize: 12, color: '#5D605D', fontWeight: '600' },
  metaVal: { fontSize: 13, color: COLORS.ink, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  signOutBtn: {
    backgroundColor: COLORS.white,
    borderWidth: 1.5,
    borderColor: COLORS.ink,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  signOutText: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.grey,
    backgroundColor: COLORS.white,
  },
  tabBtn: { paddingVertical: 8, paddingHorizontal: 11, borderRadius: 999 },
  tabBtnActive: { backgroundColor: COLORS.ink },
  tabText: { fontSize: 12, fontWeight: '600', color: COLORS.ink },
});
