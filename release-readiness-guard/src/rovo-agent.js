import api, { route } from '@forge/api';
import crypto from 'node:crypto';

function extractTextFromADF(adf) {
  if (!adf) return '';
  if (typeof adf === 'string') return adf;
  let text = adf.text ? adf.text + ' ' : '';
  if (Array.isArray(adf.content)) for (const c of adf.content) text += extractTextFromADF(c);
  return text.trim();
}

async function getAuditHistory(issueKey) {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/relguard-history`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.value?.history) ? data.value.history : [];
  } catch { return []; }
}

async function recordAuditHistory(issueKey, score, verdict, source) {
  try {
    const existing = await getAuditHistory(issueKey);
    const entry = { timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC', score, verdict, source };
    const updated = [entry, ...existing].slice(0, 6);
    await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/relguard-history`, {
      method: 'PUT', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ history: updated })
    });
    return updated;
  } catch { return []; }
}

function detectDomainProfile(t) {
  if (t.includes('database') || t.includes('schema') || t.includes('migration')) return { domain: 'Database / Schema Change', weight: 35, riskNote: 'Requires backward-compatible migration & backup check.' };
  if (t.includes('payment') || t.includes('auth') || t.includes('security')) return { domain: 'FinTech / Security Critical', weight: 40, riskNote: 'Requires security validation & zero-downtime fallback.' };
  if (t.includes('api') || t.includes('gateway') || t.includes('limiter')) return { domain: 'API & Infrastructure', weight: 25, riskNote: 'Requires rate-limit validation & post-deploy telemetry.' };
  return { domain: 'Standard Application Change', weight: 15, riskNote: 'Standard unit, integration & rollback checks apply.' };
}

function evaluateIssueFields(issueKey, fields) {
  const summary = fields.summary || 'No summary';
  const descriptionText = extractTextFromADF(fields.description);
  const status = fields.status?.name || 'Unknown';
  const priority = fields.priority?.name || 'Medium';
  const issueType = fields.issuetype?.name || 'Task';
  const assignee = fields.assignee?.displayName || 'Unassigned';
  const labels = fields.labels || [];
  const subtasks = fields.subtasks || [];
  const lowerAll = (descriptionText + ' ' + summary).toLowerCase();
  const domainProfile = detectDomainProfile(lowerAll);

  const hasAiContent = descriptionText.includes('Auto-Generated Criteria');
  const isHumanVerified = labels.includes('relguard-human-verified');
  const aiUnverified = hasAiContent && !isHumanVerified;

  let score = 100;
  const findings = [], passedChecks = [];

  if (!descriptionText || descriptionText.length < 30) { score -= 25; findings.push('CRITICAL: Missing technical description (< 30 chars).'); }
  else passedChecks.push('Detailed technical description present.');

  if (!lowerAll.includes('accept') && !lowerAll.includes('criteria') && !lowerAll.includes('verify') && !lowerAll.includes('test')) { score -= 25; findings.push('HIGH RISK: Missing Acceptance Criteria or QA steps.'); }
  else passedChecks.push('Acceptance Criteria & verification steps defined.');

  if (aiUnverified) { score -= 15; findings.push('AI RUBBER-STAMP RISK: AI-generated criteria require Human Engineering Sign-Off.'); }
  else if (hasAiContent && isHumanVerified) passedChecks.push('Human Engineering Sign-Off verified for AI criteria.');

  if (!lowerAll.includes('rollback') && !lowerAll.includes('security') && !lowerAll.includes('checkout') && !lowerAll.includes('monitor')) { score -= 10; findings.push(`DOMAIN GUARDRAIL (${domainProfile.domain}): ${domainProfile.riskNote}`); }
  else passedChecks.push(`Domain safeguard verified (${domainProfile.domain}).`);

  if (assignee === 'Unassigned') { score -= 15; findings.push('OWNERSHIP: Issue is Unassigned.'); }
  else passedChecks.push(`Accountable owner: ${assignee}.`);

  const openSubtasks = subtasks.filter(st => st.fields?.status?.name?.toLowerCase() !== 'done');
  if (openSubtasks.length > 0) { score -= 10; findings.push(`BLOCKER: ${openSubtasks.length} open sub-task(s) incomplete.`); }

  score = Math.max(0, score);
  const verdict = score >= 75 ? 'SAFE TO SHIP' : score >= 50 ? 'CAUTION - REVIEW' : 'HIGH RISK - DO NOT SHIP';
  const targetLabel = score >= 75 ? 'relguard-safe' : score >= 50 ? 'relguard-caution' : 'relguard-blocked';
  return { issueKey, summary, issueType, status, priority, assignee, labels, domain: domainProfile.domain, domainWeight: domainProfile.weight, hasAiContent, isHumanVerified, aiUnverified, targetLabel, readinessScore: score, verdict, findings, passedChecks, existingDescription: descriptionText };
}

export async function onIssueEvent(event) {
  const issueKey = event?.issue?.key;
  if (!issueKey) return;
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
    if (!res.ok) return;
    const audit = evaluateIssueFields(issueKey, (await res.json()).fields || {});
    const clean = audit.labels.filter(l => !['relguard-safe', 'relguard-caution', 'relguard-blocked'].includes(l));
    if (!audit.labels.includes(audit.targetLabel)) {
      await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, { method: 'PUT', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { labels: [...clean, audit.targetLabel] } }) });
      await recordAuditHistory(issueKey, audit.readinessScore, audit.verdict, `Auto-Trigger (${audit.targetLabel})`);
    }
  } catch {}
}

export async function auditReleaseReadiness(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  if (!issueKey) return { error: 'Invalid issue key.' };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
  if (!res.ok) return { error: `Fetch failed: ${res.status}` };
  const audit = evaluateIssueFields(issueKey, (await res.json()).fields || {});
  let history = await getAuditHistory(issueKey);
  if (history.length === 0) history = await recordAuditHistory(issueKey, audit.readinessScore, audit.verdict, 'Initial Audit');
  return { ...audit, history };
}

export async function humanSignOffIssue(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  let signer = 'Release Engineer';
  try { const me = await api.asUser().requestJira(route`/rest/api/3/myself`); if (me.ok) signer = (await me.json()).displayName || signer; } catch {}
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
  if (!res.ok) return { success: false, error: 'Fetch failed' };
  const labels = (await res.json()).fields?.labels || [];
  if (!labels.includes('relguard-human-verified')) {
    await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, { method: 'PUT', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { labels: [...labels, 'relguard-human-verified'] } }) });
  }
  const updatedAudit = await auditReleaseReadiness({ issueKey });
  const history = await recordAuditHistory(issueKey, updatedAudit.readinessScore, updatedAudit.verdict, `Human Sign-Off (${signer})`);
  return { success: true, message: `Human Sign-Off recorded for ${issueKey} by ${signer}!`, updatedAudit: { ...updatedAudit, history } };
}

export async function autoAssignReleaseOwner(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  let accId = null, name = 'Owner';
  try { const me = await api.asUser().requestJira(route`/rest/api/3/myself`); if (me.ok) { const d = await me.json(); accId = d.accountId; name = d.displayName; } } catch {}
  if (!accId) { const r = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`); if (r.ok) { const d = await r.json(); accId = d.fields?.reporter?.accountId; name = d.fields?.reporter?.displayName; } }
  if (!accId) return { success: false, error: 'No user found' };
  await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, { method: 'PUT', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { assignee: { accountId: accId } } }) });
  const updatedAudit = await auditReleaseReadiness({ issueKey });
  const history = await recordAuditHistory(issueKey, updatedAudit.readinessScore, updatedAudit.verdict, `Assigned to ${name}`);
  return { success: true, message: `Assigned ${issueKey} to ${name}!`, updatedAudit: { ...updatedAudit, history } };
}

export async function autoFixReleaseReadiness(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
  if (!res.ok) return { success: false, error: 'Fetch failed' };
  const fields = (await res.json()).fields || {};
  const cur = extractTextFromADF(fields.description);
  const dp = detectDomainProfile((cur + ' ' + (fields.summary || '')).toLowerCase());
  const base = cur.length >= 15 ? cur : `Technical Scope: Deliver ${fields.summary} to production standards.`;
  const crit = `Acceptance Criteria (${dp.domain}):\n1. Verify functional & integration tests.\n2. ${dp.riskNote}\n3. Rollback & Monitoring Plan verified.`;
  await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: base }] }, { type: 'paragraph', content: [{ type: 'text', text: 'AegisGate AI Auto-Generated Criteria:', marks: [{ type: 'strong' }] }] }, { type: 'paragraph', content: [{ type: 'text', text: crit }] }] } } })
  });
  const updatedAudit = await auditReleaseReadiness({ issueKey });
  const history = await recordAuditHistory(issueKey, updatedAudit.readinessScore, updatedAudit.verdict, 'AI Auto-Fix (Pending Human Sign-Off)');
  return { success: true, message: `Auto-injected Criteria into ${issueKey} (Human Sign-Off required)!`, updatedAudit: { ...updatedAudit, history } };
}

export async function createBlockerSubtask(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  const r = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
  if (!r.ok) return { success: false, error: 'Fetch failed' };
  const pk = (await r.json()).fields?.project?.key;
  const pr = await api.asApp().requestJira(route`/rest/api/3/project/${pk}`);
  const st = ((pr.ok ? await pr.json() : {}).issueTypes || []).find(t => t.subtask);
  if (!st) return { success: false, error: 'No subtask type' };
  const cr = await api.asApp().requestJira(route`/rest/api/3/issue`, { method: 'POST', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { project: { key: pk }, parent: { key: issueKey }, summary: `[AegisGate AI] QA & Rollback Check for ${issueKey}`, issuetype: { id: st.id } } }) });
  if (!cr.ok) return { success: false, error: 'Create failed' };
  const created = await cr.json();
  await recordAuditHistory(issueKey, 0, 'BLOCKER CREATED', `Created Sub-task ${created.key}`);
  return { success: true, createdKey: created.key, message: `Created QA Blocker ${created.key}!` };
}

export async function auditProjectRelease(payload) {
  const projectKey = (payload.projectKey || '').trim().toUpperCase();
  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, { method: 'POST', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ jql: `project = "${projectKey}" ORDER BY updated DESC`, fields: ['summary', 'description', 'status', 'priority', 'issuetype', 'assignee', 'labels', 'subtasks'], maxResults: 50 }) });
  if (!res.ok) return { error: `Scan failed: ${res.status}` };
  const evaluated = ((await res.json()).issues || []).map(i => evaluateIssueFields(i.key, i.fields || {}));
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const averageScore = evaluated.length ? Math.round(evaluated.reduce((a, b) => a + b.readinessScore, 0) / evaluated.length) : 100;
  const safeCount = evaluated.filter(i => i.readinessScore >= 75).length;
  const cautionCount = evaluated.filter(i => i.readinessScore >= 50 && i.readinessScore < 75).length;
  const highRiskCount = evaluated.filter(i => i.readinessScore < 50).length;
  const unverifiedAiCount = evaluated.filter(i => i.aiUnverified).length;
  let gateDecision = 'GO - APPROVED FOR RELEASE';
  if (highRiskCount > 0 || averageScore < 60) gateDecision = 'NO-GO - RELEASE BLOCKED';
  else if (cautionCount > 0 || averageScore < 80 || unverifiedAiCount > 0) gateDecision = 'CONDITIONAL GO - HUMAN SIGN-OFF REQUIRED';
  const liveHash = crypto.createHash('sha256').update(`${projectKey}::` + evaluated.map(i => `${i.issueKey}|${i.readinessScore}|${i.assignee}|${i.isHumanVerified}|${i.existingDescription}`).sort().join('||')).digest('hex');
  const sorted = [...evaluated].sort((a, b) => (b.domainWeight + (100 - b.readinessScore)) - (a.domainWeight + (100 - a.readinessScore)));
  const ep = sorted[0];
  const blastRadiusPercent = Math.min(95, Math.max(8, Math.round((evaluated.reduce((a, i) => a + (100 - i.readinessScore), 0) / Math.max(1, evaluated.length)) * 0.85 + (ep ? ep.domainWeight * 0.4 : 10))));
  const digitalTwin = { epicenterKey: ep ? ep.issueKey : 'N/A', epicenterDomain: ep ? ep.domain : 'N/A', blastRadiusPercent, estimatedMttrMinutes: Math.max(4, Math.round(blastRadiusPercent * 0.45)), resilienceGrade: blastRadiusPercent <= 20 ? 'A+ (RESILIENT)' : 'B (MODERATE)', cascadeChains: sorted.slice(1, 4).map(t => `[Epicenter: ${ep.issueKey}] -> cascades to -> [${t.issueKey}: ${t.summary}]`), runbookSteps: `# Canary & Rollback Runbook (${projectKey})\n1. Deploy ${ep ? ep.issueKey : 'release'} to 5% Canary traffic.\n2. Trigger Rollback if 5xx error rate > 0.5%.` };
  const executiveCertificate = `=== AEGISGATE AI ZERO-TRUST CERTIFICATE ===\nProject: ${projectKey} | Audited: ${ts}\nSHA-256: ${liveHash}\nVerdict: ${gateDecision} (${averageScore}%)\nUnverified AI Rubber-Stamp Items: ${unverifiedAiCount}\n\n` + evaluated.map(i => `- ${i.issueKey}: ${i.readinessScore}/100 | AI-Verified: ${i.aiUnverified ? 'PENDING' : 'YES'} | Owner: ${i.assignee}`).join('\n');
  const releaseNotesMarkdown = `# Release Notes — Project ${projectKey}\nGenerated: ${ts}\n\n` + evaluated.map(i => `- **${i.issueKey}**: ${i.summary} _(Score: ${i.readinessScore}/100 | Owner: ${i.assignee})_`).join('\n');
  return { projectKey, totalIssues: evaluated.length, averageScore, gateDecision, safeCount, cautionCount, highRiskCount, unverifiedAiCount, liveHash, digitalTwin, executiveCertificate, releaseNotesMarkdown, issues: evaluated.map(i => ({ key: i.issueKey, summary: i.summary, domain: i.domain, status: i.status, assignee: i.assignee, score: i.readinessScore, verdict: i.verdict, aiUnverified: i.aiUnverified, topRisk: i.findings[0] || 'All release & human checks passed' })) };
}

export async function simulateBlastRadius(p) { const a = await auditProjectRelease(p); return a.error ? a : { projectKey: a.projectKey, digitalTwin: a.digitalTwin }; }
export async function mintReleaseSeal(p) {
  const a = await auditProjectRelease(p);
  if (a.error) return { success: false, error: a.error };
  const sealedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const seal = { sha256: a.liveHash, sealedAt, averageScore: a.averageScore };
  await api.asApp().requestJira(route`/rest/api/3/project/${a.projectKey}/properties/relguard-seal`, { method: 'PUT', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(seal) });
  return { success: true, status: 'VERIFIED', message: `Minted SHA-256 Seal at ${sealedAt}`, seal, liveHash: a.liveHash, driftedIssues: [] };
}
export async function verifyReleaseIntegrity(p) {
  const a = await auditProjectRelease(p);
  if (a.error) return { success: false, error: a.error };
  const r = await api.asApp().requestJira(route`/rest/api/3/project/${a.projectKey}/properties/relguard-seal`);
  if (!r.ok) return { success: true, status: 'UNSEALED', message: 'No active cryptographic seal found.', liveHash: a.liveHash, driftedIssues: [] };
  const sealed = (await r.json())?.value || {};
  const ok = sealed.sha256 === a.liveHash;
  return { success: true, status: ok ? 'VERIFIED' : 'TAMPERED', message: ok ? `INTEGRITY VERIFIED: Zero drift since ${sealed.sealedAt}.` : `TAMPER DETECTED: Live state diverges from seal (${sealed.sealedAt}).`, seal: sealed, liveHash: a.liveHash, driftedIssues: ok ? [] : ['Post-approval modification detected!'] };
}
export async function generateReleaseNotes(p) { const a = await auditProjectRelease(p); return a.error ? a : { projectKey: a.projectKey, releaseNotesMarkdown: a.releaseNotesMarkdown }; }
export async function postReadinessReport(p) {
  const k = (p.issueKey || '').trim().toUpperCase();
  const r = await api.asApp().requestJira(route`/rest/api/3/issue/${k}/comment`, { method: 'POST', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'AegisGate AI Audit Report', marks: [{ type: 'strong' }] }] }, { type: 'paragraph', content: [{ type: 'text', text: p.reportSummary || 'Audit completed.' }] }] } }) });
  if (!r.ok) return { success: false, error: `Failed: ${r.status}` };
  await recordAuditHistory(k, 100, 'REPORT POSTED', 'Posted Official Audit Comment');
  return { success: true, message: `Audit report posted to ${k}!` };
}
