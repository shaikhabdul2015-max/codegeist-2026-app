import Resolver from '@forge/resolver';
import {
  auditReleaseReadiness,
  autoFixReleaseReadiness,
  auditProjectRelease,
  postReadinessReport
} from './rovo-agent.js';

const resolver = new Resolver();

resolver.define('runAudit', async ({ context }) => {
  const issueKey = context.extension.issue.key;
  return await auditReleaseReadiness({ issueKey });
});

resolver.define('autoFix', async ({ context }) => {
  const issueKey = context.extension.issue.key;
  return await autoFixReleaseReadiness({ issueKey });
});

resolver.define('autoFixIssueKey', async ({ payload }) => {
  return await autoFixReleaseReadiness({ issueKey: payload.issueKey });
});

resolver.define('runProjectAudit', async ({ context }) => {
  const projectKey = context.extension.project.key;
  return await auditProjectRelease({ projectKey });
});

resolver.define('postReport', async ({ payload, context }) => {
  const issueKey = context.extension.issue.key;
  return await postReadinessReport({ issueKey, reportSummary: payload.reportSummary });
});

export const handler = resolver.getDefinitions();
