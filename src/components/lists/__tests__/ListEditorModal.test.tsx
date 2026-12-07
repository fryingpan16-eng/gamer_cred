import { fireEvent, render, screen } from '@testing-library/react-native';

import { DEFAULT_SMART_RULE } from '@/utils/smartLists';

import { ListEditorModal } from '../ListEditorModal';

jest.mock('@/services/supabase', () => ({ supabase: {}, bindAuthAutoRefreshToAppState: () => () => undefined, isSupabaseConfigured: true }));

const noop = () => undefined;
const base = { visible: true, saving: false, error: null, onSave: noop, onClose: noop };

describe('ListEditorModal admin-only options', () => {
  it('non-admins never see the smart list option on a new list', async () => {
    await render(<ListEditorModal {...base} />);
    expect(screen.queryByText('Smart list (admin)')).toBeNull();
  });

  it('admins do', async () => {
    await render(<ListEditorModal {...base} allowSmart />);
    expect(screen.getByText('Smart list (admin)')).toBeTruthy();
  });

  it('a non-admin editing an existing smart list sees the rule read-only, not the rule builder', async () => {
    const initial = { title: 'Top 500 games', description: '', isRanked: true, isPublic: true, smartRule: DEFAULT_SMART_RULE, rateRushGame: null };
    await render(<ListEditorModal {...base} initial={initial} />);
    expect(screen.getByText(/Fills itself: Top 500 games/)).toBeTruthy();
    expect(screen.queryByText('Rank by')).toBeNull();
  });

  it('picks the Rate Rush game and says when a list is too long to play', async () => {
    const onSave = jest.fn();
    const initial = { title: 'Huge', description: '', isRanked: false, isPublic: true, smartRule: null, rateRushGame: null };
    await render(<ListEditorModal {...base} initial={initial} gameCount={120} onSave={onSave} />);
    expect(screen.getByText(/This one has 120, so it can't be played/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Score Rush' }));
    await fireEvent.press(screen.getByText('Save List'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ rateRushGame: 'numeric' }));
  });
});
