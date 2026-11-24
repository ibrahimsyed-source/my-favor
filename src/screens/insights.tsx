import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getInsightsApi, PalInsights } from '../api/endpoints';

// Favor Pal Insights — earnings + favor analytics, computed server-side and
// drawn with plain Views (no chart dependency) in the provider-side dark
// language (page ink + navy cards + brand red).

const BG = '#0D0A0A';
const CARD = '#252A38';
const CARD_ALT = '#2E3442';
const TEXT = '#FFFFFF';
const SUBTLE = 'rgba(255,255,255,0.6)';
const FAINT = 'rgba(255,255,255,0.10)';
const RED = '#ED1C24';
const STAR = '#FFBD00';
const P400 = 'Poppins_400Regular';
const P500 = 'Poppins_500Medium';
const P600 = 'Poppins_600SemiBold';

const money = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: n < 100 ? 2 : 0 })}`;
const TIER_LABEL: Record<string, string> = { tiny: 'Tiny', small: 'Small', big: 'Big', huge: 'Huge', custom: 'Custom', negotiate: 'Custom' };
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function StatTile({ label, value, sub, icon, star }: { label: string; value: string; sub?: string; icon?: any; star?: boolean }) {
  return (
    <View style={st.tile}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {star ? <Ionicons name="star" size={16} color={STAR} /> : icon ? <Ionicons name={icon} size={16} color={RED} /> : null}
        <Text style={st.tileValue}>{value}</Text>
      </View>
      <Text style={st.tileLabel}>{label}</Text>
      {sub ? <Text style={st.tileSub}>{sub}</Text> : null}
    </View>
  );
}

// Vertical bar chart. data: [{ label, value }]; value label shown for the max.
function VBars({ data, format }: { data: { label: string; value: number }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View style={st.vbarsRow}>
      {data.map((d, i) => {
        const h = Math.max(2, Math.round((d.value / max) * 92));
        const top = d.value === max && d.value > 0;
        return (
          <View key={i} style={st.vbarCol}>
            {top ? <Text style={st.vbarValue} numberOfLines={1}>{format(d.value)}</Text> : <View style={{ height: 14 }} />}
            <View style={{ flex: 1, justifyContent: 'flex-end' }}>
              <View style={[st.vbar, { height: h, backgroundColor: d.value > 0 ? RED : FAINT }]} />
            </View>
            <Text style={st.vbarLabel} numberOfLines={1}>{d.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export const Insights = ({ navigation }: any) => {
  const [data, setData] = useState<PalInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [errored, setErrored] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrored(false);
    getInsightsApi()
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => { if (!cancelled) setErrored(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [attempt]);

  const hasData = !!data && (data.earnings.total > 0 || data.favors.completed > 0);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={st.page}>
      <View style={st.topBar}>
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back" style={st.backBtn}>
          <Ionicons name="chevron-back" size={22} color={TEXT} />
        </TouchableOpacity>
        <Text style={st.topTitle}>Insights</Text>
        <View style={st.backBtn} />
      </View>

      {loading ? (
        <View style={st.center}><ActivityIndicator color={TEXT} /></View>
      ) : errored ? (
        <View style={st.center}>
          <Ionicons name="bar-chart-outline" size={54} color={SUBTLE} />
          <Text style={st.emptyTitle}>Insights unavailable</Text>
          <Text style={st.emptySub}>We couldn’t load your insights. Please try again.</Text>
          <TouchableOpacity onPress={() => setAttempt((a) => a + 1)} style={st.retryBtn} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Try again">
            <Text style={st.retryText}>TRY AGAIN</Text>
          </TouchableOpacity>
        </View>
      ) : !hasData ? (
        <View style={st.center}>
          <Ionicons name="trending-up-outline" size={54} color={SUBTLE} />
          <Text style={st.emptyTitle}>No insights yet</Text>
          <Text style={st.emptySub}>Complete favors and your earnings, ratings and trends will show up here.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}>
          {/* Stat tiles */}
          <View style={st.tileRow}>
            <StatTile label="Total earned" value={money(data!.earnings.total)} icon="cash-outline" />
            <StatTile label="This month" value={money(data!.earnings.thisMonth)} icon="calendar-outline" />
          </View>
          <View style={st.tileRow}>
            <StatTile label="Favors done" value={String(data!.favors.completed)} sub={`${data!.favors.thisMonth} this month`} icon="checkmark-done-outline" />
            <StatTile
              label={data!.favors.reviews === 1 ? '1 review' : `${data!.favors.reviews} reviews`}
              value={data!.favors.avgRating > 0 ? data!.favors.avgRating.toFixed(1) : 'New'}
              star
            />
          </View>

          {/* Earnings trend */}
          <View style={st.section}>
            <Text style={st.sectionTitle}>Earnings — last 8 weeks</Text>
            <Text style={st.sectionSub}>This week: {money(data!.earnings.thisWeek)}</Text>
            <VBars data={data!.earnings.trend.map((t) => ({ label: t.label, value: t.amount }))} format={(n) => money(n)} />
          </View>

          {/* By favor size */}
          {data!.byTier.length > 0 ? (
            <View style={st.section}>
              <Text style={st.sectionTitle}>Earnings by favor size</Text>
              {(() => {
                const max = Math.max(1, ...data!.byTier.map((t) => t.amount));
                return data!.byTier.map((t) => (
                  <View key={t.tier} style={st.hbarRow}>
                    <Text style={st.hbarLabel}>{TIER_LABEL[t.tier] ?? 'Custom'}</Text>
                    <View style={st.hbarTrack}>
                      <View style={[st.hbarFill, { width: `${Math.max(4, (t.amount / max) * 100)}%` }]} />
                    </View>
                    <Text style={st.hbarValue}>{money(t.amount)}</Text>
                  </View>
                ));
              })()}
            </View>
          ) : null}

          {/* Busiest days */}
          <View style={st.section}>
            <Text style={st.sectionTitle}>Busiest days</Text>
            <Text style={st.sectionSub}>Completed favors by day of week</Text>
            <VBars data={data!.byWeekday.map((v, i) => ({ label: WEEKDAYS[i], value: v }))} format={(n) => String(n)} />
          </View>

          {data!.favors.cancelled > 0 ? (
            <Text style={st.footnote}>{data!.favors.cancelled} cancelled favor{data!.favors.cancelled === 1 ? '' : 's'} (not counted in earnings).</Text>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: BG },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, color: TEXT, fontSize: 17, fontFamily: P600, textAlign: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  emptyTitle: { color: TEXT, fontSize: 17, fontFamily: P600, marginTop: 14 },
  emptySub: { color: SUBTLE, fontSize: 14, lineHeight: 20, fontFamily: P400, textAlign: 'center', marginTop: 6 },
  retryBtn: { marginTop: 20, height: 44, borderRadius: 8, paddingHorizontal: 36, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#000000', fontSize: 14, fontFamily: P500, letterSpacing: 1 },

  tileRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  tile: { flex: 1, backgroundColor: CARD, borderRadius: 16, padding: 16 },
  tileValue: { color: TEXT, fontSize: 22, fontFamily: P600 },
  tileLabel: { color: SUBTLE, fontSize: 13, fontFamily: P400, marginTop: 4 },
  tileSub: { color: SUBTLE, fontSize: 11, fontFamily: P400, marginTop: 2 },

  section: { backgroundColor: CARD, borderRadius: 16, padding: 16, marginTop: 14 },
  sectionTitle: { color: TEXT, fontSize: 15, fontFamily: P600 },
  sectionSub: { color: SUBTLE, fontSize: 12, fontFamily: P400, marginTop: 2 },

  vbarsRow: { flexDirection: 'row', alignItems: 'flex-end', height: 150, marginTop: 14, gap: 6 },
  vbarCol: { flex: 1, alignItems: 'center', height: '100%' },
  vbar: { width: '72%', borderRadius: 4, minHeight: 2 },
  vbarValue: { color: TEXT, fontSize: 9, fontFamily: P500, height: 14 },
  vbarLabel: { color: SUBTLE, fontSize: 10, fontFamily: P400, marginTop: 6 },

  hbarRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 10 },
  hbarLabel: { color: TEXT, fontSize: 13, fontFamily: P500, width: 52 },
  hbarTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: CARD_ALT, overflow: 'hidden' },
  hbarFill: { height: '100%', borderRadius: 5, backgroundColor: RED },
  hbarValue: { color: TEXT, fontSize: 12, fontFamily: P500, width: 58, textAlign: 'right' },

  footnote: { color: SUBTLE, fontSize: 12, fontFamily: P400, marginTop: 16, textAlign: 'center' },
});

export default Insights;
