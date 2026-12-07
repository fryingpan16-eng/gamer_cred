import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native';

const FLIP_MS = 220;
const onPhone = Platform.OS === 'ios' || Platform.OS === 'android';

/** The OS "Reduce Motion" setting, kept current. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (live) setReduce(value);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/**
 * A card flip for Rate Rush (phase 4, phones only): the card turns in edge-on
 * when it's dealt and again when `face` changes (the reveal). A `style`
 * transform on an Animated.View: NativeWind transform classes must never be
 * toggled after the first render. Off on the web and with Reduce Motion.
 */
export function useCardFlip(face: unknown) {
  const reduce = useReduceMotion();
  const enabled = onPhone && !reduce;
  // Made once; an Animated.Value is driven by the animation, not by renders.
  const [angle] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!enabled) {
      angle.setValue(0);
      return;
    }
    angle.setValue(1);
    const animation = Animated.timing(angle, { toValue: 0, duration: FLIP_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [face, enabled, angle]);

  return useMemo(
    () => ({ transform: [{ perspective: 900 }, { rotateY: angle.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }] }),
    [angle],
  );
}
