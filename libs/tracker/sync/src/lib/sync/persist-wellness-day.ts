import {
  attachSessionsToWellness,
  upsertWellness,
} from '@oefen/shared/database';

import type { WellnessDayPayload } from './types';

/** Upsert a Wellness row and attach same-day sessions that lack a link. */
export async function persistWellnessDay(
  payload: WellnessDayPayload,
  userId?: string,
) {
  const row = await upsertWellness(payload, userId);
  await attachSessionsToWellness(payload.calendarDate, row.id, userId);
  return row;
}
