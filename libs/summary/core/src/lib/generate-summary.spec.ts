import { Agent } from '@mastra/core/agent';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  getCheckpointById: vi.fn(),
  findPriorCheckpoint: vi.fn(),
  getActiveGoalAt: vi.fn(),
  listWellnessInPeriod: vi.fn(),
  upsertSummary: vi.fn(),
  getUser: vi.fn(),
  isUserSyncEnabled: (status: string) => status === 'active',
  markSummarySmsSent: vi.fn(),
}));
const notify = vi.hoisted(() => ({ sendSummarySms: vi.fn() }));

vi.mock('@oefen/shared/database', () => db);
vi.mock('@oefen/shared/utils/notify', () => notify);

import { generateSummary } from '../index';
import { getSummaryAgent } from './agent';

const ENV_KEYS = [
  'SUMMARY_MODEL',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'NETLIFY_TOKEN',
  'NETLIFY_SITE_ID',
] as const;

const savedEnv: Record<string, string | undefined> = {};
let modelsUsed: string[] = [];
let logSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;

function setEnv(overrides: Partial<Record<(typeof ENV_KEYS)[number], string>>) {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, overrides);
}

describe('generateSummary (Slice 1: cloud providers & credential guard)', () => {
  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    vi.clearAllMocks();
    modelsUsed = [];
    vi.spyOn(Agent.prototype, 'generate').mockImplementation(async function (this: Agent) {
      modelsUsed.push(String(this.model));
      return { text: 'Weekly summary.' } as never;
    });
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    db.getCheckpointById.mockImplementation(async (id: string) => ({
      id,
      type: 'weekly',
      periodStart: new Date('2026-12-07T00:00:00.000Z'),
      periodEnd: new Date('2026-12-14T00:00:00.000Z'),
      sessionCount: 2,
      durationS: 3600,
      distanceM: 10000,
      metricsJson: null,
      goalSnapshot: null,
    }));
    db.findPriorCheckpoint.mockResolvedValue(null);
    db.getActiveGoalAt.mockResolvedValue(null);
    db.listWellnessInPeriod.mockResolvedValue([]);
    db.upsertSummary.mockImplementation(async ({ content }: { content: string }) => ({
      id: 'sum-1',
      content,
      smsSentAt: null,
    }));
    db.getUser.mockResolvedValue({ status: 'active', phoneE164: '+15551234567' });
    db.markSummarySmsSent.mockResolvedValue(undefined);
    notify.sendSummarySms.mockResolvedValue({ skipped: false });
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    vi.restoreAllMocks();
  });

  it.each([
    { label: 'default Gemini missing key', env: {} },
    { label: 'openai missing key with Gemini key set', env: { SUMMARY_MODEL: 'openai/gpt-4o-mini', GOOGLE_GENERATIVE_AI_API_KEY: 'goog-secret' } },
    { label: 'multi-key netlify missing NETLIFY_SITE_ID', env: { SUMMARY_MODEL: 'netlify/openai/gpt-4o', NETLIFY_TOKEN: 'ntl-secret', GOOGLE_GENERATIVE_AI_API_KEY: 'goog-secret' } },
  ])('skips before DB/LLM work when $label', async ({ env }) => {
    setEnv(env);
    await expect(generateSummary('cp-1')).resolves.toEqual({ skipped: true });
    expect(db.getCheckpointById).not.toHaveBeenCalled();
  });

  it('resolves agent and promptVersion lazily across cloud providers without leaking keys', async () => {
    const runs = [
      { id: 'cp-1', model: 'google/gemini-2.5-flash-lite', env: { GOOGLE_GENERATIVE_AI_API_KEY: 'goog-secret' } },
      { id: 'cp-2', model: 'openai/gpt-4o-mini', env: { SUMMARY_MODEL: 'openai/gpt-4o-mini', OPENAI_API_KEY: 'sk-openai-secret' } },
      { id: 'cp-3', model: 'anthropic/claude-3-5-haiku-20241022', env: { SUMMARY_MODEL: 'anthropic/claude-3-5-haiku-20241022', ANTHROPIC_API_KEY: 'sk-ant-secret' } },
    ] as const;

    const versions: string[] = [];
    for (const run of runs) {
      setEnv(run.env);
      const res = await generateSummary(run.id);
      expect(res.skipped).toBe(false);
      expect(getSummaryAgent().model).toBe(run.model);
      expect(modelsUsed.at(-1)).toBe(run.model);
      expect(db.getCheckpointById).toHaveBeenLastCalledWith(run.id);

      const saved = db.upsertSummary.mock.lastCall?.[0] as { checkpointId: string; promptVersion: string };
      expect(saved.checkpointId).toBe(run.id);
      versions.push(saved.promptVersion);
    }

    expect(new Set(versions).size).toBe(3);
    expect(notify.sendSummarySms).toHaveBeenCalledTimes(3);

    const output = [...versions, ...logSpy.mock.calls.flat(), ...warnSpy.mock.calls.flat()]
      .map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))
      .join(' ');
    for (const secret of ['goog-secret', 'sk-openai-secret', 'sk-ant-secret']) {
      expect(output).not.toContain(secret);
    }
  });

  it.each(['gpt-4o-mini', 'google/', '/gpt-4o', '   ', 'unknown-provider/model'])(
    'rejects invalid SUMMARY_MODEL (%j) before DB/LLM calls',
    async (model) => {
      setEnv({ SUMMARY_MODEL: model, GOOGLE_GENERATIVE_AI_API_KEY: 'goog-secret' });
      await expect(generateSummary('cp-1')).rejects.toThrow();
      expect(db.getCheckpointById).not.toHaveBeenCalled();
    },
  );
});
