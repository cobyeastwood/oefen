import { createHash } from 'node:crypto';
import { Agent } from '@mastra/core/agent';
import {
  getProviderConfig,
  parseModelString,
  type MastraModelConfig,
} from '@mastra/core/llm';

const SUMMARY_INSTRUCTIONS = `You describe frozen training facts in plain language, max 120 words.
Use only numbers present in the provided JSON. Never invent, extrapolate, or estimate values.
You may state comparisons between the provided checkpoints and the goal target as arithmetic facts.
When pace fields are present, state elapsed time versus progress in one sentence, and the gap to target in one sentence, as numbers only.
When volumeDelta is present, state current distance versus the trailing average once. Never characterize the change as good, bad, risky, or safe.
Never advise, prescribe, recommend, warn, or suggest any training action. Never speculate about causes.
If data is sparse, say so plainly.`;

const DEFAULT_SUMMARY_MODEL = 'google/gemini-2.5-flash-lite';

/** Tag for summary input shape; bump when prompt JSON fields change. */
export const SUMMARY_INPUT_SCHEMA_TAG = 'volume-delta-v1';

export type SummaryModelConfig = {
  kind: 'router';
  model: string;
  provider: string;
  modelId: string;
  requiredEnvVars: readonly string[];
};

function parseAndValidateRouterModel(rawModel: string): SummaryModelConfig {
  const trimmed = rawModel.trim();
  const { provider, modelId } = parseModelString(trimmed);
  if (!provider || !modelId || /\s/.test(provider) || /\s/.test(modelId)) {
    throw new Error(
      `Invalid SUMMARY_MODEL "${trimmed}": expected "<provider>/<model>"`,
    );
  }

  const providerConfig = getProviderConfig(provider);
  if (!providerConfig) {
    throw new Error(
      `Unknown SUMMARY_MODEL provider "${provider}" in "${trimmed}"`,
    );
  }

  if (provider === 'netlify') {
    const nested = parseModelString(modelId);
    if (!nested.provider || !nested.modelId) {
      throw new Error(
        `Invalid SUMMARY_MODEL "${trimmed}": expected "netlify/<provider>/<model>"`,
      );
    }
  }

  const requiredEnvVars = Array.isArray(providerConfig.apiKeyEnvVar)
    ? providerConfig.apiKeyEnvVar
    : [providerConfig.apiKeyEnvVar];

  return {
    kind: 'router',
    model: trimmed,
    provider,
    modelId,
    requiredEnvVars,
  };
}

/** Resolve active summary model configuration from environment variables. */
export function resolveSummaryModelConfig(): SummaryModelConfig {
  const raw = process.env['SUMMARY_MODEL'];
  const modelSpec = raw === undefined || raw === '' ? DEFAULT_SUMMARY_MODEL : raw;
  return parseAndValidateRouterModel(modelSpec);
}

/** Return missing credential env var names for the active summary model. */
export function getMissingSummaryCredentials(
  config: SummaryModelConfig = resolveSummaryModelConfig(),
): string[] {
  return config.requiredEnvVars.filter((envVar) => !process.env[envVar]?.trim());
}

/** Check whether required credentials exist for the active summary model. */
export function hasSummaryCredentials(
  config: SummaryModelConfig = resolveSummaryModelConfig(),
): boolean {
  return getMissingSummaryCredentials(config).length === 0;
}

/** Compute deterministic prompt version hash for the active model and instructions. */
export function getPromptVersion(
  config: SummaryModelConfig = resolveSummaryModelConfig(),
): string {
  return createHash('sha256')
    .update(SUMMARY_INSTRUCTIONS)
    .update('\0')
    .update(config.model)
    .update('\0')
    .update(SUMMARY_INPUT_SCHEMA_TAG)
    .digest('hex')
    .slice(0, 12);
}

let cachedAgent: { key: string; agent: Agent } | null = null;

/** Get or lazily instantiate the Mastra summary Agent for the active config. */
export function getSummaryAgent(): Agent {
  const config = resolveSummaryModelConfig();
  const cacheKey = config.model;

  if (!cachedAgent || cachedAgent.key !== cacheKey) {
    cachedAgent = {
      key: cacheKey,
      agent: new Agent({
        id: 'summary',
        name: 'Summary',
        instructions: SUMMARY_INSTRUCTIONS,
        model: config.model as MastraModelConfig,
      }),
    };
  }

  return cachedAgent.agent;
}
