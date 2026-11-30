import { Capsule, HStack, Image, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, frame, offset, opacity, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

// Lock-screen / Dynamic Island Live Activity for a member's in-flight favor —
// the Uber-style "straight line with a moving car" the member can watch without
// unlocking their phone. The app only STARTS and ENDS this activity; every
// content update (ETA, progress, status) arrives from the server as an APNs
// `liveactivity` push (see server/src/lib/live-activity.ts), so it stays live
// while My Favor is backgrounded or the phone is locked.
//
// NOTE: the component body runs in the widget extension's isolated runtime
// ('widget' directive): no hooks, no outer-scope references, @expo/ui views
// only — every constant it needs is declared inside the function.

export type FavorActivityPhase = 'moving' | 'arrived' | 'working' | 'done' | 'cancelled';

export type FavorActivityProps = {
  // The pal's first name, e.g. "Jordan" (server refreshes it on first push).
  palName: string;
  // Human status line, e.g. "is on the way".
  statusLabel: string;
  // Expected arrival as epoch MILLISECONDS; null/0 = unknown (no ETA shown).
  etaAt: number | null;
  // 0..1 share of the pal's approach already covered.
  progress: number;
  // Drives the icon + track styling.
  phase: FavorActivityPhase;
};

const FavorActivity = (props: FavorActivityProps, environment: LiveActivityEnvironment) => {
  'widget';
  const BRAND = '#ED1C24';
  const dim = environment.isLuminanceReduced;
  const accent = dim ? '#FFFFFF' : BRAND;
  const trackBase = '#8E8E93';
  const phase: string = props.phase;
  const moving = phase === 'moving';
  const terminal = phase === 'done' || phase === 'cancelled';
  const p = Math.max(0, Math.min(1, typeof props.progress === 'number' ? props.progress : 0));
  // Fill the whole track once the pal is on site or beyond.
  const fillShare = moving ? p : 1;
  const eta = moving && props.etaAt ? new Date(props.etaAt) : null;

  const carIcon =
    phase === 'cancelled' ? 'xmark.circle.fill'
    : phase === 'done' ? 'checkmark.circle.fill'
    : phase === 'working' ? 'figure.walk'
    : 'car.fill';

  // Fixed-width track: the activity body can't measure itself, and 272pt fits
  // every iPhone the app ships on (narrowest banner ≈ 307pt inner width).
  const TRACK = 272;
  const CAR = 22;
  const carX = Math.max(0, Math.min(TRACK - CAR, fillShare * TRACK - CAR / 2));

  const track = (w: number, carSize: number) => {
    const cx = Math.max(0, Math.min(w - carSize, fillShare * w - carSize / 2));
    return (
      <ZStack modifiers={[frame({ width: w, height: carSize + 6 })]}>
        <Capsule modifiers={[frame({ width: w, height: 4 }), foregroundStyle(trackBase), opacity(0.35)]} />
        <HStack modifiers={[frame({ width: w, height: 4 })]}>
          <Capsule modifiers={[frame({ width: Math.max(4, fillShare * w), height: 4 }), foregroundStyle(accent)]} />
          <Spacer />
        </HStack>
        <HStack modifiers={[frame({ width: w })]}>
          <Spacer />
          <Image systemName="house.fill" size={13} color={fillShare > 0.97 ? accent : trackBase} />
        </HStack>
        <HStack modifiers={[frame({ width: w })]}>
          <Image
            systemName={carIcon}
            size={carSize}
            color={accent}
            modifiers={[offset({ x: cx, y: 0 })]}
          />
          <Spacer />
        </HStack>
      </ZStack>
    );
  };

  return {
    banner: (
      <VStack modifiers={[padding({ horizontal: 16, vertical: 14 })]}>
        <HStack>
          <Text modifiers={[font({ weight: 'semibold', size: 16 })]}>
            {props.palName} {props.statusLabel}
          </Text>
          <Spacer />
          {eta ? (
            <Text date={eta} dateStyle="relative" modifiers={[font({ weight: 'semibold', size: 14 }), foregroundStyle(accent)]} />
          ) : (
            <Text modifiers={[font({ weight: 'semibold', size: 14 }), foregroundStyle(accent)]}>
              {terminal ? '' : phase === 'arrived' ? 'Here' : ''}
            </Text>
          )}
        </HStack>
        <HStack modifiers={[padding({ top: 10 })]}>
          <Spacer />
          {track(TRACK, CAR)}
          <Spacer />
        </HStack>
      </VStack>
    ),
    compactLeading: <Image systemName={carIcon} size={16} color={accent} modifiers={[padding({ leading: 4 })]} />,
    compactTrailing: eta ? (
      <Text date={eta} dateStyle="timer" countsDown modifiers={[font({ weight: 'semibold', size: 13 }), foregroundStyle(accent), frame({ maxWidth: 52 }), padding({ trailing: 4 })]} />
    ) : (
      <Text modifiers={[font({ weight: 'semibold', size: 13 }), foregroundStyle(accent), padding({ trailing: 4 })]}>
        {phase === 'arrived' ? 'Here' : phase === 'done' ? 'Done' : ''}
      </Text>
    ),
    minimal: <Image systemName={carIcon} size={14} color={accent} />,
    expandedLeading: (
      <VStack modifiers={[padding({ all: 10 })]}>
        <Image systemName={carIcon} size={22} color={accent} />
      </VStack>
    ),
    expandedTrailing: (
      <VStack modifiers={[padding({ all: 10 })]}>
        {eta ? (
          <Text date={eta} dateStyle="relative" modifiers={[font({ weight: 'bold', size: 16 }), foregroundStyle(accent)]} />
        ) : (
          <Text modifiers={[font({ weight: 'bold', size: 16 }), foregroundStyle(accent)]}>
            {phase === 'arrived' ? 'Here' : phase === 'done' ? 'Done' : ''}
          </Text>
        )}
      </VStack>
    ),
    expandedCenter: (
      <Text modifiers={[font({ weight: 'semibold', size: 15 })]}>
        {props.palName} {props.statusLabel}
      </Text>
    ),
    expandedBottom: (
      <HStack modifiers={[padding({ horizontal: 10, bottom: 10 })]}>
        <Spacer />
        {track(220, 18)}
        <Spacer />
      </HStack>
    ),
  };
};

// The name 'FavorActivity' is the content-state key APNs pushes must reference
// (server builds `content-state.name` from it) — keep them in sync.
export default createLiveActivity<FavorActivityProps>('FavorActivity', FavorActivity);
