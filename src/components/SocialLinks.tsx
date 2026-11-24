import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// Renders a user's opt-in social links as tappable chips. Accepts a handle OR a
// full URL for each and normalizes to an openable URL. Returns null when the
// user has set none, so callers can drop it in unconditionally.

type Socials = { instagram?: string; tiktok?: string; twitter?: string; socialLink?: string };

const clean = (v: string) => v.trim().replace(/^@/, '');
const isUrl = (v: string) => /^https?:\/\//i.test(v.trim());

// handle -> platform URL; a pasted full URL is used as-is.
function toUrl(kind: 'instagram' | 'tiktok' | 'twitter' | 'other', raw: string): string {
  const v = raw.trim();
  if (isUrl(v)) return v;
  const h = clean(v);
  switch (kind) {
    case 'instagram': return `https://instagram.com/${h}`;
    case 'tiktok': return `https://tiktok.com/@${h}`;
    case 'twitter': return `https://x.com/${h}`;
    default: return `https://${v}`;
  }
}

function label(kind: 'instagram' | 'tiktok' | 'twitter' | 'other', raw: string): string {
  const v = raw.trim();
  if (kind === 'other') return isUrl(v) ? v.replace(/^https?:\/\//i, '').replace(/\/$/, '') : v;
  return isUrl(v) ? `@${v.replace(/\/+$/, '').split('/').pop()}` : `@${clean(v)}`;
}

export function SocialLinks({
  instagram, tiktok, twitter, socialLink, dark = false,
}: Socials & { dark?: boolean }) {
  const items: { kind: 'instagram' | 'tiktok' | 'twitter' | 'other'; icon: any; value: string }[] = [];
  if (instagram) items.push({ kind: 'instagram', icon: 'logo-instagram', value: instagram });
  if (tiktok) items.push({ kind: 'tiktok', icon: 'logo-tiktok', value: tiktok });
  if (twitter) items.push({ kind: 'twitter', icon: 'logo-twitter', value: twitter });
  if (socialLink) items.push({ kind: 'other', icon: 'link', value: socialLink });
  if (items.length === 0) return null;

  const open = (kind: 'instagram' | 'tiktok' | 'twitter' | 'other', value: string) => {
    const url = toUrl(kind, value);
    Linking.openURL(url).catch(() => {
      if (Platform.OS === 'web') window.open(url, '_blank');
    });
  };

  const c = dark
    ? { text: '#FFFFFF', sub: 'rgba(255,255,255,0.64)', chip: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.14)' }
    : { text: '#0D0A0A', sub: 'rgba(13,10,10,0.55)', chip: '#F4F4F4', border: 'rgba(13,10,10,0.08)' };

  return (
    <View style={st.wrap}>
      <Text style={[st.title, { color: c.text }]}>Socials</Text>
      <View style={st.row}>
        {items.map((it) => (
          <TouchableOpacity
            key={it.kind}
            onPress={() => open(it.kind, it.value)}
            activeOpacity={0.8}
            accessibilityRole="link"
            accessibilityLabel={`Open ${it.kind === 'other' ? 'link' : it.kind}: ${label(it.kind, it.value)}`}
            style={[st.chip, { backgroundColor: c.chip, borderColor: c.border }]}
          >
            <Ionicons name={it.icon} size={16} color={c.text} />
            <Text style={[st.chipText, { color: c.text }]} numberOfLines={1}>{label(it.kind, it.value)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { marginTop: 14 },
  title: { fontSize: 15, fontFamily: 'Poppins_600SemiBold', marginBottom: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '100%',
  },
  chipText: { fontSize: 13, fontFamily: 'Poppins_500Medium', flexShrink: 1 },
});

export default SocialLinks;
