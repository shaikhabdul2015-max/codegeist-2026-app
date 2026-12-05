import Resolver from '@forge/resolver';
import { auditReleaseReadiness, postReadinessReport } from './rovo-agent.js';

const resolver = new Resolver();

resolver.define('runAudit', async ({ context }) => {
  const issueKey = context.extension.issue.key;
  return await auditReleaseReadiness({ issueKey });
});

resolver.define('postReport', async ({ payload, context }) => {
  const issueKey = context.extension.issue.key;
  return await postReadinessReport({ issueKey, reportSummary: payload.reportSummary });
});

export const handler = resolver.getDefinitions();
