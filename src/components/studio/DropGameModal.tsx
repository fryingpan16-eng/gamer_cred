import { useState } from 'react';
import { Text, View } from 'react-native';

import { RetroGamingPCAlert, RetroGamingPCButton, RetroGamingPCCheckbox, RetroGamingPCModal } from '@/components/ui';
import type { DropProgress, DropReason } from '@/types/database.types';
import { DROP_PROGRESS, DROP_REASONS } from '@/utils/drops';

export type DropChoice = { reason: DropReason | null; progress: DropProgress | null; leaveBacklog: boolean };

type DropGameModalProps = {
  visible: boolean;
  gameTitle: string;
  /** Offer "Take it off my Backlog" only when it's there. */
  inBacklog: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onDrop: (choice: DropChoice) => void;
};

/** Drop a Now Playing game: an optional reason and how far you got, then it leaves the slot. */
export function DropGameModal({ visible, gameTitle, inBacklog, busy, error, onClose, onDrop }: DropGameModalProps) {
  return (
    <RetroGamingPCModal visible={visible} title={`Drop ${gameTitle}`} onClose={onClose} dismissOnBackdrop={!busy}>
      {/* Mounted per opening so each drop starts blank. */}
      {visible ? <DropForm inBacklog={inBacklog} busy={busy} error={error} onClose={onClose} onDrop={onDrop} /> : null}
    </RetroGamingPCModal>
  );
}

function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T | null;
  onChange: (next: T | null) => void;
  disabled: boolean;
}) {
  return (
    <View className="gap-1.5">
      <Text className="retrogamingpc-label">{label}</Text>
      <View className="flex-row flex-wrap gap-1.5" accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => (
          <RetroGamingPCButton
            key={o.id}
            variant={o.id === value ? 'primary' : 'default'}
            label={o.label}
            accessibilityRole="radio"
            accessibilityState={{ selected: o.id === value, disabled }}
            disabled={disabled}
            // Tap the chosen one again to clear it: both are optional.
            onPress={() => onChange(o.id === value ? null : o.id)}
          />
        ))}
      </View>
    </View>
  );
}

function DropForm({ inBacklog, busy, error, onClose, onDrop }: Omit<DropGameModalProps, 'visible' | 'gameTitle'>) {
  const [reason, setReason] = useState<DropReason | null>(null);
  const [progress, setProgress] = useState<DropProgress | null>(null);
  const [leaveBacklog, setLeaveBacklog] = useState(true);

  return (
    <View className="gap-3">
      {error ? <RetroGamingPCAlert message={error} /> : null}
      <Choices label="Why? (optional)" options={DROP_REASONS} value={reason} onChange={setReason} disabled={busy} />
      <Choices label="How far did you get? (optional)" options={DROP_PROGRESS} value={progress} onChange={setProgress} disabled={busy} />
      {inBacklog ? (
        <RetroGamingPCCheckbox
          checked={leaveBacklog}
          label="Take it off my Backlog"
          onToggle={() => setLeaveBacklog((v) => !v)}
          disabled={busy}
        />
      ) : null}
      <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">
        It leaves Now Playing, and its running notes and preliminary rating are discarded (write a review first to keep
        them). It goes on your Dropped list, which people see the same way as your Now Playing. You can pick it back up any
        time.
      </Text>
      <View className="flex-row justify-end gap-2 border-t border-t-retrogamingpc-accent pt-2">
        <RetroGamingPCButton variant="cancel" label="Cancel" onPress={onClose} disabled={busy} />
        <RetroGamingPCButton
          variant="danger"
          label="Drop game"
          loading={busy}
          onPress={() => onDrop({ reason, progress, leaveBacklog: inBacklog && leaveBacklog })}
        />
      </View>
    </View>
  );
}
