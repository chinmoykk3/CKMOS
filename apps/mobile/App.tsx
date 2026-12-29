import React, { useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

type Tab = 'Home' | 'Timetable' | 'Alerts' | 'Profile';

const COLORS = {
  ivory: '#F7F7F3',
  white: '#FFFFFF',
  ink: '#171918',
  mint: '#D0EBDD',
  yellow: '#F1DE56',
  grey: '#E5E2D9',
};

export default function App() {
  const [tab, setTab] = useState<Tab>('Home');

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.label}>CKMOS MOBILE · {tab.toUpperCase()}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'Home' && (
          <>
            <Text style={styles.headline}>Your campus day.</Text>
            <View style={[styles.card, styles.cardDark]}>
              <Text style={[styles.label, { color: COLORS.ivory }]}>API TARGET</Text>
              <Text style={[styles.statTitle, { color: COLORS.white }]}>/api/v1</Text>
              <Text style={[styles.body, { color: COLORS.ivory }]}>
                Connect expo-secure-store + Keycloak PKCE before shipping to devices.
              </Text>
            </View>
            <View style={[styles.card, { backgroundColor: COLORS.mint }]}>
              <Text style={styles.label}>STUDENT &amp; FACULTY</Text>
              <Text style={styles.body}>
                High-frequency access for timetable, attendance, fee balance, approvals, and push notices.
              </Text>
            </View>
          </>
        )}

        {tab === 'Timetable' && (
          <View style={styles.card}>
            <Text style={styles.label}>WEEKLY TIMETABLE</Text>
            <Text style={styles.body}>Fetch live slots from GET /api/v1/staff/timetable.</Text>
          </View>
        )}

        {tab === 'Alerts' && (
          <View style={styles.card}>
            <Text style={styles.label}>NOTIFICATIONS</Text>
            <Text style={styles.body}>Fetch live notices from GET /api/v1/notifications.</Text>
          </View>
        )}

        {tab === 'Profile' && (
          <View style={styles.card}>
            <Text style={styles.label}>IDENTITY</Text>
            <Text style={styles.body}>Uses OIDC system-browser PKCE sign-in via Keycloak.</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.tabBar}>
        {(['Home', 'Timetable', 'Alerts', 'Profile'] as Tab[]).map((item) => {
          const active = tab === item;
          return (
            <TouchableOpacity
              key={item}
              onPress={() => setTab(item)}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.tabText, active && { color: COLORS.white }]}>{item}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.ivory },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.grey,
  },
  content: { padding: 20, gap: 14 },
  headline: { fontSize: 32, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.8 },
  label: { fontSize: 11, fontWeight: '600', letterSpacing: 1.4, color: COLORS.ink },
  statTitle: { fontSize: 28, fontWeight: '700', marginTop: 6 },
  body: { fontSize: 14, lineHeight: 20, color: COLORS.ink, marginTop: 6 },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 20,
    padding: 20,
  },
  cardDark: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.grey,
    backgroundColor: COLORS.white,
  },
  tabBtn: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  tabBtnActive: { backgroundColor: COLORS.ink },
  tabText: { fontSize: 12, fontWeight: '600', color: COLORS.ink },
});
