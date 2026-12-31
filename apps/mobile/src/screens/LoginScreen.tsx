import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { signInMobilePortal } from '../api';
import type { MobilePortal, MobileSession } from '../storage';
import { COLORS } from '../theme';

interface Props {
  defaultApiBaseUrl: string;
  onSignedIn: (session: MobileSession) => void;
}

export function LoginScreen({ defaultApiBaseUrl, onSignedIn }: Props) {
  const [portal, setPortal] = useState<MobilePortal>('student');
  const [apiBaseUrl, setApiBaseUrl] = useState(defaultApiBaseUrl);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin() {
    if (!identifier.trim()) {
      setError('Enter your email or registration number.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await signInMobilePortal({
      apiBaseUrl,
      portal,
      identifier,
      password: password || undefined,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSignedIn(res.data);
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <View style={styles.brandRow}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>CK</Text>
        </View>
        <Text style={styles.brandName}>CKMOS Mobile</Text>
      </View>

      <Text style={styles.headline}>Sign in to campus.</Text>
      <Text style={styles.subtitle}>
        Separate portals for students and faculty/HODs. Permissions are enforced server-side.
      </Text>

      <View style={styles.segment}>
        <TouchableOpacity
          onPress={() => setPortal('student')}
          style={[styles.segBtn, portal === 'student' && { backgroundColor: COLORS.yellow, borderColor: COLORS.ink }]}
        >
          <Text style={styles.segText}>Student</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setPortal('faculty')}
          style={[styles.segBtn, portal === 'faculty' && { backgroundColor: COLORS.mint, borderColor: COLORS.ink }]}
        >
          <Text style={styles.segText}>Faculty / HOD</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>
          {portal === 'student' ? 'EMAIL OR REGISTRATION NO.' : 'FACULTY / HOD EMAIL'}
        </Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={portal === 'faculty' ? 'email-address' : 'default'}
          placeholder={portal === 'student' ? 'CKM26-CSE-0001' : 'faculty@university.edu'}
          placeholderTextColor="#6B6D6A"
          value={identifier}
          onChangeText={setIdentifier}
        />

        <Text style={[styles.label, { marginTop: 12 }]}>PASSWORD (OPTIONAL IN DEV)</Text>
        <TextInput
          style={styles.input}
          secureTextEntry
          placeholder="Enter password if required"
          placeholderTextColor="#6B6D6A"
          value={password}
          onChangeText={setPassword}
        />

        <Text style={[styles.label, { marginTop: 12 }]}>API SERVER URL</Text>
        <TextInput
          style={[styles.input, { fontSize: 12 }]}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          value={apiBaseUrl}
          onChangeText={setApiBaseUrl}
        />
        <Text style={styles.hint}>
          Auto-detected from Metro host when running on a physical phone. Edit to match your server URL.
        </Text>

        {error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <TouchableOpacity
          onPress={() => void handleLogin()}
          disabled={submitting}
          style={styles.primaryBtn}
        >
          {submitting ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <Text style={styles.primaryBtnText}>
              Sign in as {portal === 'student' ? 'Student' : 'Faculty / HOD'}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 14, flexGrow: 1, justifyContent: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: { color: COLORS.white, fontWeight: '700', fontSize: 13 },
  brandName: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  headline: { fontSize: 32, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.8 },
  subtitle: { fontSize: 14, lineHeight: 20, color: COLORS.ink, opacity: 0.78 },
  segment: { flexDirection: 'row', gap: 10 },
  segBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.grey,
    backgroundColor: COLORS.white,
    alignItems: 'center',
  },
  segText: { fontWeight: '600', color: COLORS.ink, fontSize: 14 },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 20,
    padding: 20,
  },
  label: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, color: COLORS.ink },
  input: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.ivory,
    color: COLORS.ink,
    fontSize: 14,
  },
  hint: {
    marginTop: 6,
    fontSize: 11,
    lineHeight: 15,
    color: '#5D605D',
  },
  errorBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 12,
    backgroundColor: COLORS.yellow,
    borderWidth: 1,
    borderColor: COLORS.ink,
  },
  errorText: { color: COLORS.ink, fontSize: 13, fontWeight: '500' },
  primaryBtn: {
    marginTop: 16,
    backgroundColor: COLORS.ink,
    paddingVertical: 13,
    borderRadius: 999,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontWeight: '600', fontSize: 15 },
});
