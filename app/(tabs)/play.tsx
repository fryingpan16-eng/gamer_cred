import { GuestScreen } from '@/components/auth/MembersOnly';
import { RateRushHub } from '@/components/play/RateRushHub';
import { useIsGuest } from '@/hooks/useAuth';

/** Play tab: the Rate Rush menu (migration 000055). */
export default function PlayScreen() {
  const isGuest = useIsGuest();
  if (isGuest) return <GuestScreen title="Play" feature="play Rate Rush and rate popular games fast" />;
  return <RateRushHub />;
}
