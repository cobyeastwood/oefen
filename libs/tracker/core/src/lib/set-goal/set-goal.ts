import { getActiveGoalTip, updateGoalStatus } from '@oefen/shared/database';

import { abandonOtherActiveTips } from './abandon-other-active-tips';
import { createGoalFromInput } from './create-goal-from-input';
import type { SetGoalInput } from './types';

export type { GoalRevision, SetGoalInput } from './types';

async function createActiveTip(
  input: SetGoalInput,
  effectiveFrom: Date,
  userId?: string,
) {
  await abandonOtherActiveTips(undefined, userId);
  return createGoalFromInput(input, effectiveFrom, undefined, userId);
}

/** Create or revise the active goal tip for `userId`. */
export async function setGoal(input: SetGoalInput, userId?: string) {
  const activeGoal = await getActiveGoalTip(userId);
  const effectiveFrom = new Date();

  if (!activeGoal) {
    return { goal: await createActiveTip(input, effectiveFrom, userId) };
  }

  if (!input.revision) {
    throw new Error('revision is required when an active goal exists');
  }

  if (input.revision === 'replace') {
    await updateGoalStatus(activeGoal.id, 'abandoned');
    return { goal: await createActiveTip(input, effectiveFrom, userId) };
  }

  if (input.revision === 'update') {
    const goal = await createGoalFromInput(input, effectiveFrom, {
      continuesId: activeGoal.id,
    }, userId);
    await abandonOtherActiveTips(goal.id, userId);
    return { goal };
  }

  throw new Error(`Unknown revision: ${String(input.revision)}`);
}
