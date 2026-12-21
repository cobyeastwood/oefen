import {
  getMissingSummaryCredentials,
  getSummaryAgent,
  hasSummaryCredentials,
  resolveSummaryModelConfig,
} from './agent';
import { buildSummaryPrompt } from './build-summary-prompt';
import { dispatchSummarySms } from './dispatch-summary-sms';
import { loadSummaryContext } from './load-summary-context';
import { persistSummary } from './persist-summary';

async function generateSummaryText(prompt: string): Promise<string> {
  const startedAt = Date.now();
  const result = await getSummaryAgent().generate(prompt);
  const content = result.text?.trim();
  if (!content) {
    throw new Error('Summary returned empty content');
  }

  console.log('[summary] Agent responded', {
    durationMs: Date.now() - startedAt,
    contentLength: content.length,
  });
  return content;
}

/** Load context → prompt agent → persist summary → optionally SMS. */
export async function generateSummary(checkpointId: string) {
  const config = resolveSummaryModelConfig();
  if (!hasSummaryCredentials(config)) {
    const missing = getMissingSummaryCredentials(config);
    console.warn(
      `[summary] ${missing.join(', ')} not set — skipping summary`,
      { provider: config.provider },
    );
    return { skipped: true as const };
  }

  const context = await loadSummaryContext(checkpointId);

  const content = await generateSummaryText(buildSummaryPrompt(context));

  const summary = await persistSummary(checkpointId, content);
  console.log('[summary] Summary persisted', {
    checkpointId,
    summaryId: summary.id,
    contentLength: content.length,
  });

  await dispatchSummarySms(summary, context.checkpoint);

  return { skipped: false as const, summary };
}
