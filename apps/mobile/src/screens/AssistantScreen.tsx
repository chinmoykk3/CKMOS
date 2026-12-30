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
import { queryAssistant, type AssistantAnswer } from '../api';
import type { MobileSession } from '../storage';
import { COLORS } from '../theme';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: AssistantAnswer;
}

export function AssistantScreen({ session }: { session: MobileSession }) {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    const trimmed = question.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: trimmed }]);
    setQuestion('');

    const res = await queryAssistant(session, trimmed);
    setLoading(false);
    if (res.ok) {
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: res.data.answer, meta: res.data },
      ]);
    } else {
      setError(res.error);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.headline}>Assistant.</Text>
      <Text style={styles.small}>
        Permission-filtered RAG answers grounded in university policies and notices.
      </Text>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="Ask about attendance, exams, or fees…"
          placeholderTextColor="#6B6D6A"
          value={question}
          onChangeText={setQuestion}
        />
        <TouchableOpacity onPress={() => void ask()} disabled={loading} style={styles.askBtn}>
          {loading ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.askText}>Ask</Text>}
        </TouchableOpacity>
      </View>

      {error && (
        <View style={styles.warn}><Text style={styles.body}>{error}</Text></View>
      )}

      {messages.map((m) => (
        <View key={m.id} style={[styles.card, m.role === 'user' && styles.userCard]}>
          <Text style={[styles.label, m.role === 'user' && { color: COLORS.ivory }]}>
            {m.role === 'user' ? 'YOU' : m.meta?.grounded ? 'GROUNDED ANSWER' : 'NO MATCHING SOURCES'}
          </Text>
          <Text style={[styles.body, m.role === 'user' && { color: COLORS.white }]}>{m.text}</Text>
          {m.meta && m.meta.citations.length > 0 && (
            <View style={styles.cites}>
              {m.meta.citations.map((c) => (
                <Text key={c.chunk_id} style={styles.citeBadge}>{c.title}</Text>
              ))}
            </View>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 18, gap: 12 },
  headline: { fontSize: 28, fontWeight: '700', color: COLORS.ink, letterSpacing: -0.6 },
  small: { fontSize: 12, color: COLORS.ink, opacity: 0.72, marginTop: -6 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.white,
    color: COLORS.ink,
    fontSize: 14,
  },
  askBtn: {
    backgroundColor: COLORS.ink,
    borderRadius: 999,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  askText: { color: COLORS.white, fontWeight: '600', fontSize: 14 },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.grey,
    borderRadius: 18,
    padding: 16,
    gap: 6,
  },
  userCard: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  warn: {
    backgroundColor: COLORS.yellow,
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: 16,
    padding: 12,
  },
  label: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, color: COLORS.ink },
  body: { fontSize: 14, lineHeight: 20, color: COLORS.ink },
  cites: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  citeBadge: {
    backgroundColor: COLORS.mint,
    color: COLORS.ink,
    fontSize: 11,
    fontWeight: '600',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
});
