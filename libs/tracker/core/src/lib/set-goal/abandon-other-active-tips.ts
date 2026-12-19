import { listActiveGoals, updateGoalStatus } from '@oefen/shared/database';

/** Ensure at most one tip remains active by abandoning any sibling tips. */
export async function abandonOtherActiveTips(keepId?: string, userId?: string) {
  const tips = await listActiveGoals(userId);
  for (const tip of tips) {
    if (tip.id === keepId) continue;
    await updateGoalStatus(tip.id, 'abandoned');
  }
}
