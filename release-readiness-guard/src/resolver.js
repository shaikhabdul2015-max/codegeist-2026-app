import Resolver from '@forge/resolver';
import {
  auditReleaseReadiness,
  autoFixReleaseReadiness,
  autoAssignReleaseOwner,
  createBlockerSubtask,
  auditProjectRelease,
  mintReleaseSeal,
  verifyReleaseIntegrity,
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

resolver.define('autoAssign', async ({ context }) => {
  const issueKey = context.extension.issue.key;
  return await autoAssignReleaseOwner({ issueKey });
});

resolver.define('autoFixIssueKey', async ({ payload }) => {
  return await autoFixReleaseReadiness({ issueKey: payload.issueKey });
});

resolver.define('autoAssignIssueKey', async ({ payload }) => {
  return await autoAssignReleaseOwner({ issueKey: payload.issueKey });
});

resolver.define('autoFixBatch', async ({ payload }) => {
  const keys = payload.issueKeys || [];
  let fixedCount = 0;
  for (const k of keys) {
    const res = await autoFixReleaseReadiness({ issueKey: k });
    if (res.success) fixedCount++;
  }
  return { success: true, fixedCount };
});

resolver.define('autoAssignBatch', async ({ payload }) => {
  const keys = payload.issueKeys || [];
  let assignedCount = 0;
  for (const k of keys) {
    const res = await autoAssignReleaseOwner({ issueKey: k });
    if (res.success) assignedCount++;
  }
  return { success: true, assignedCount };
});

resolver.define('createBlocker', async ({ context }) => {
  const issueKey = context.extension.issue.key;
  return await createBlockerSubtask({ issueKey });
});

resolver.define('runProjectAudit', async ({ context }) => {
  const projectKey = context.extension.project.key;
  return await auditProjectRelease({ projectKey });
});

resolver.define('mintSeal', async ({ context }) => {
  const projectKey = context.extension.project.key;
  return await mintReleaseSeal({ projectKey });
});

resolver.define('verifySeal', async ({ context }) => {
  const projectKey = context.extension.project.key;
  return await verifyReleaseIntegrity({ projectKey });
});

resolver.define('postReport', async ({ payload, context }) => {
  const issueKey = context.extension.issue.key;
  return await postReadinessReport({ issueKey, reportSummary: payload.reportSummary });
});

export const handler = resolver.getDefinitions();
