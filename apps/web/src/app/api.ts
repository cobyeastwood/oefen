import type { GoalRevision, SetGoalInput } from '@oefen/tracker/core';
import type { DistancePeriod, GoalType } from '@oefen/shared/types';

export type User = {
  id: string;
  phoneE164: string | null;
  status: 'active' | 'paused' | 'disabled';
};

export type Goal = {
  id: string;
  targetMetric: string;
  targetValue: number;
  unit: string;
  deadline: string | null;
  note: string | null;
  status: string;
  effectiveFrom?: string;
};

export type { GoalRevision, DistancePeriod, GoalType };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });

  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.error ?? `Request failed: ${response.status}`);
  }

  return body as T;
}

export function getUser() {
  return request<{ user: User }>('/api/user');
}

export function updateUser(input: {
  phoneE164?: string | null;
  status?: User['status'];
}) {
  return request<{ user: User }>('/api/user', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function getGoals() {
  return request<{ goals: Goal[] }>('/api/goals');
}

export type ProgressSummary = {
  content: string;
  promptVersion: string;
  smsSentAt: string | null;
};

export type Checkpoint = {
  id: string;
  type: string;
  periodStart: string;
  periodEnd: string;
  sessionCount: number;
  durationS: number;
  distanceM: number;
  metricsJson: unknown;
  pace: unknown;
  milestone: number | null;
  volumeDelta: unknown;
  goalId: string | null;
  goalSnapshot: unknown;
  sessionId: string | null;
  createdAt: string;
  summary?: ProgressSummary;
};

export function getCheckpoints() {
  return request<{ checkpoints: Checkpoint[] }>('/api/checkpoints');
}

type SetGoalRequest = Omit<SetGoalInput, 'deadline'> & {
  deadline?: string | null;
};

export function setGoal(input: SetGoalRequest) {
  return request('/api/goals', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
