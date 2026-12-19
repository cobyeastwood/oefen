import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@oefen/shared/database', () => ({
  getActiveGoalTip: vi.fn(),
  updateGoalStatus: vi.fn(),
  createGoal: vi.fn(),
  listActiveGoals: vi.fn(),
}));

import {
  createGoal,
  getActiveGoalTip,
  listActiveGoals,
  updateGoalStatus,
} from '@oefen/shared/database';
import { createGoalFromInput } from './create-goal-from-input';
import { abandonOtherActiveTips } from './abandon-other-active-tips';
import { setGoal } from './set-goal';
import type { SetGoalInput } from './types';

const validInput: SetGoalInput = {
  type: 'distance',
  period: 'week',
  targetValue: 10000,
  deadlineMonths: 3,
};

function reset() {
  vi.mocked(getActiveGoalTip).mockReset().mockResolvedValue(null);
  vi.mocked(listActiveGoals).mockReset().mockResolvedValue([] as never);
  vi.mocked(updateGoalStatus).mockReset().mockResolvedValue(undefined as never);
  vi.mocked(createGoal).mockReset().mockResolvedValue({ id: 'goal-1', userId: 'u-1' } as never);
}

describe('per-user goal threading', () => {
  beforeEach(() => reset());

  it('createGoalFromInput stamps the supplied userId', async () => {
    await createGoalFromInput(validInput, new Date(), undefined, 'u-1');
    expect(vi.mocked(createGoal)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createGoal).mock.calls[0]?.[1]).toBe('u-1');
  });

  it('createGoalFromInput defaults to no explicit user (legacy path) when omitted', async () => {
    await createGoalFromInput(validInput, new Date());
    // Second arg is userId — undefined means the DB layer applies DEFAULT_USER_ID.
    expect(vi.mocked(createGoal).mock.calls[0]?.[1]).toBeUndefined();
  });

  it('abandonOtherActiveTips scopes listActiveGoals to the user', async () => {
    await abandonOtherActiveTips(undefined, 'u-2');
    expect(vi.mocked(listActiveGoals)).toHaveBeenCalledWith('u-2');
  });

  it('setGoal with no active goal creates a goal for the user', async () => {
    await setGoal(validInput, 'u-3');
    expect(vi.mocked(getActiveGoalTip)).toHaveBeenCalledWith('u-3');
    expect(vi.mocked(createGoal).mock.calls[0]?.[1]).toBe('u-3');
  });

  it('setGoal revising an active goal abandons the old tip for the user', async () => {
    vi.mocked(getActiveGoalTip).mockResolvedValue({ id: 'goal-old' } as never);
    await setGoal({ ...validInput, revision: 'replace' }, 'u-4');
    expect(vi.mocked(getActiveGoalTip)).toHaveBeenCalledWith('u-4');
    expect(vi.mocked(updateGoalStatus)).toHaveBeenCalledWith('goal-old', 'abandoned');
    expect(vi.mocked(createGoal).mock.calls.at(-1)?.[1]).toBe('u-4');
  });
});
