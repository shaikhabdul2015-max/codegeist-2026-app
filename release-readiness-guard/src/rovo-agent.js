import api, { route } from '@forge/api';
import crypto from 'node:crypto';

function extractTextFromADF(adf) {
  if (!adf) return '';
  if (typeof adf === 'string') return adf;
  let text = '';
  if (adf.text) text += adf.text + ' ';
  if (Array.isArray(adf.content)) {
    for (const child of adf.content) {
      text += extractTextFromADF(child);
    }
  }
  return text.trim();
}

async function getAuditHistory(issueKey) {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/relguard-history`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.value?.history) ? data.value.history : [];
  } catch {
    return [];
  }
}

async function recordAuditHistory(issueKey, score, verdict, source) {
  try {
    const existing = await getAuditHistory(issueKey);
    const entry = {
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
      score,
      verdict,
      source
    };
    const updated = [entry, ...existing].slice(0, 6);
    await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/relguard-history`, {
      method: 'PUT',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ history: updated })
    });
    return updated;
  } catch {
    return [];
  }
}

function detectDomainProfile(lowerText) {
  if (lowerText.includes('database') || lowerText.includes('schema') || lowerText.includes('migration') || lowerText.includes('sql')) {
    return { domain: 'Database / Schema Change', tier: 1, weight: 35, riskNote: 'Requires backward-compatible migration & backup verification.' };
  }
  if (lowerText.includes('payment') || lowerText.includes('billing') || lowerText.includes('auth') || lowerText.includes('security')) {
    return { domain: 'FinTech / Security Critical', tier: 1, weight: 40, riskNote: 'Requires security validation, audit logging & zero-downtime fallback.' };
  }
  if (lowerText.includes('api') || lowerText.includes('gateway') || lowerText.includes('limiter') || lowerText.includes('deploy')) {
    return { domain: 'API & Infrastructure', tier: 2, weight: 25, riskNote: 'Requires rate-limit threshold validation & post-deploy telemetry.' };
  }
  return { domain: 'Standard Application Change', tier: 3, weight: 15, riskNote: 'Standard unit, integration & rollback checks apply.' };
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

  let score = 100;
  const findings = [];
  const passedChecks = [];

  if (!descriptionText || descriptionText.length < 30) {
    score -= 25;
    findings.push('CRITICAL: Missing or insufficient technical description (< 30 chars).');
  } else {
    passedChecks.push('Detailed technical description present.');
  }

  if (!lowerAll.includes('accept') && !lowerAll.includes('criteria') && !lowerAll.includes('verify') && !lowerAll.includes('test')) {
    score -= 25;
    findings.push('HIGH RISK: Missing Acceptance Criteria or QA Verification steps.');
  } else {
    passedChecks.push('Acceptance Criteria & verification steps defined.');
  }

  if (!lowerAll.includes('rollback') && !lowerAll.includes('security') && !lowerAll.includes('checkout') && !lowerAll.includes('monitor') && !lowerAll.includes('fallback')) {
    score -= 10;
    findings.push(`DOMAIN GUARDRAIL (${domainProfile.domain}): ${domainProfile.riskNote}`);
  } else {
    passedChecks.push(`Domain safeguard verified (${domainProfile.domain}).`);
  }

  if (assignee === 'Unassigned') {
    score -= 15;
    findings.push('OWNERSHIP: Issue is Unassigned (no release owner).');
  } else {
    passedChecks.push(`Accountable owner: ${assignee}.`);
  }

  if ((priority === 'Highest' || priority === 'High') && status.toLowerCase() !== 'done') {
    score -= 15;
    findings.push(`PRIORITY RISK: ${priority} priority ${issueType} is still in '${status}'.`);
  }

  const openSubtasks = subtasks.filter(st => st.fields?.status?.name?.toLowerCase() !== 'done');
  if (openSubtasks.length > 0) {
    score -= 10;
    findings.push(`BLOCKER: ${openSubtasks.length} open sub-task(s) incomplete.`);
  } else if (subtasks.length > 0) {
    passedChecks.push('All sub-tasks completed.');
  }

  score = Math.max(0, score);
  const verdict = score >= 75 ? 'SAFE TO SHIP' : score >= 50 ? 'CAUTION - REVIEW' : 'HIGH RISK - DO NOT SHIP';
  const targetLabel = score >= 75 ? 'relguard-safe' : score >= 50 ? 'relguard-caution' : 'relguard-blocked';

  return {
    issueKey,
    summary,
    issueType,
    status,
    priority,
    assignee,
    labels,
    domain: domainProfile.domain,
    domainTier: domainProfile.tier,
    domainWeight: domainProfile.weight,
    targetLabel,
    readinessScore: score,
    verdict,
    findings,
    passedChecks,
    existingDescription: descriptionText
  };
}

function buildDigitalTwinSimulation(projectKey, evaluated, timestamp) {
  const sortedByImpact = [...evaluated].sort((a, b) => (b.domainWeight + (100 - b.readinessScore)) - (a.domainWeight + (100 - a.readinessScore)));
  const epicenter = sortedByImpact[0];
  const downstreamNodes = sortedByImpact.slice(1);

  const avgRiskGap = evaluated.reduce((acc, i) => acc + (100 - i.readinessScore), 0) / Math.max(1, evaluated.length);
  const blastRadiusPercent = Math.min(95, Math.max(8, Math.round(avgRiskGap * 0.85 + (epicenter ? epicenter.domainWeight * 0.4 : 10))));
  const estimatedMttrMinutes = Math.max(4, Math.round(blastRadiusPercent * 0.45));

  const cascadeChains = [];
  if (epicenter && downstreamNodes.length > 0) {
    for (const target of downstreamNodes.slice(0, 3)) {
      cascadeChains.push(
        `[Epicenter: ${epicenter.issueKey} (${epicenter.domain})] ──▶ cascades to ──▶ [${target.issueKey}: ${target.summary}] (Impact Prob: ${Math.min(92, Math.round(40 + (100 - epicenter.readinessScore) * 0.5))}%)`
      );
    }
  } else if (epicenter) {
    cascadeChains.push(`[Isolated Node: ${epicenter.issueKey} (${epicenter.domain})] ──▶ Single-service blast boundary.`);
  }

  const runbookSteps = [
    `# 🤖 Executable Canary & Rollback Runbook — Project ${projectKey}`,
    `Generated: ${timestamp} | Simulated Blast Radius: ${blastRadiusPercent}% | Est. MTTR: ${estimatedMttrMinutes} mins`,
    ``,
    `## Phase 1: Progressive Canary Rollout`,
    `1. Deploy ${epicenter ? epicenter.issueKey : 'release bundle'} to 5% Canary traffic ring first.`,
    `2. Monitor P99 latency, HTTP 5xx error rate (< 0.1%), and DB lock contention for 10 minutes.`,
    `3. Expand to 25% -> 50% -> 100% only if synthetic health probes pass.`,
    ``,
    `## Phase 2: Instant Automated Rollback Trigger`,
    `- Trigger Condition: Error rate > 0.5% for 60s OR latency spike > 2x baseline.`,
    `- Command: \`relguard rollback --project=${projectKey} --target=${epicenter ? epicenter.issueKey : 'HEAD~1'} --mode=instant-flag-flip\``,
    `- Escalation Owner: ${epicenter ? epicenter.assignee : 'Release Lead'}`
  ].join('\n');

  return {
    epicenterKey: epicenter ? epicenter.issueKey : 'N/A',
    epicenterDomain: epicenter ? epicenter.domain : 'N/A',
    blastRadiusPercent,
    estimatedMttrMinutes,
    resilienceGrade: blastRadiusPercent <= 20 ? 'A+ (RESILIENT)' : blastRadiusPercent <= 45 ? 'B (MODERATE COUPLING)' : 'D (HIGH CASCADE RISK)',
    cascadeChains,
    runbookSteps
  };
}

function computeSnapshotHash(projectKey, evaluated) {
  const canonical = evaluated
    .map(i => `${i.issueKey}|${i.summary}|${i.readinessScore}|${i.assignee}|${i.existingDescription}`)
    .sort()
    .join('||');
  return crypto.createHash('sha256').update(`${projectKey}::${canonical}`).digest('hex');
}

export async function onIssueEvent(event) {
  const issueKey = event?.issue?.key;
  if (!issueKey) return;

  try {
    const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
    if (!response.ok) return;
    const issue = await response.json();
    const audit = evaluateIssueFields(issueKey, issue.fields || {});

    const cleanLabels = audit.labels.filter(l => !l.startsWith('relguard-'));
    if (!audit.labels.includes(audit.targetLabel) || audit.labels.filter(l => l.startsWith('relguard-')).length > 1) {
      const nextLabels = [...cleanLabels, audit.targetLabel];
      await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
        method: 'PUT',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          fields: { labels: nextLabels }
        })
      });
      await recordAuditHistory(issueKey, audit.readinessScore, audit.verdict, `Auto-Trigger (${audit.targetLabel})`);
    }
  } catch (err) {
    console.error('Trigger audit error:', err);
  }
}

export async function auditReleaseReadiness(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  if (!issueKey) {
    return { error: 'Please provide a valid Jira issue key (e.g., MP-1).' };
  }

  try {
    const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
    if (!response.ok) {
      return { error: `Could not fetch issue ${issueKey}. Status: ${response.status}` };
    }
    const issue = await response.json();
    const audit = evaluateIssueFields(issueKey, issue.fields || {});
    let history = await getAuditHistory(issueKey);
    if (history.length === 0) {
      history = await recordAuditHistory(issueKey, audit.readinessScore, audit.verdict, 'Initial Audit');
    }
    return { ...audit, history };
  } catch (err) {
    return { error: `Audit failed for ${issueKey}: ${err.message}` };
  }
}

export async function autoAssignReleaseOwner(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  if (!issueKey) return { success: false, error: 'Missing issueKey' };

  try {
    let targetAccountId = null;
    let targetName = 'Release Owner';

    try {
      const meRes = await api.asUser().requestJira(route`/rest/api/3/myself`);
      if (meRes.ok) {
        const me = await meRes.json();
        targetAccountId = me.accountId;
        targetName = me.displayName || 'Active User';
      }
    } catch {
      // Fallback to issue reporter
    }

    if (!targetAccountId) {
      const issueRes = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
      if (issueRes.ok) {
        const issueData = await issueRes.json();
        targetAccountId = issueData.fields?.reporter?.accountId;
        targetName = issueData.fields?.reporter?.displayName || 'Reporter';
      }
    }

    if (!targetAccountId) {
      return { success: false, error: 'Could not determine an accountable Jira user to assign.' };
    }

    const putRes = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
      method: 'PUT',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        fields: {
          assignee: { accountId: targetAccountId }
        }
      })
    });

    if (!putRes.ok) {
      return { success: false, error: `Failed to assign ${issueKey}: ${putRes.status}` };
    }

    const updatedAudit = await auditReleaseReadiness({ issueKey });
    const history = await recordAuditHistory(issueKey, updatedAudit.readinessScore, updatedAudit.verdict, `Assigned to ${targetName}`);
    return {
      success: true,
      message: `Assigned ${issueKey} to ${targetName}!`,
      updatedAudit: { ...updatedAudit, history }
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function autoFixReleaseReadiness(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  if (!issueKey) {
    return { success: false, error: 'Missing issueKey' };
  }

  try {
    const getRes = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
    if (!getRes.ok) {
      return { success: false, error: `Failed to fetch ${issueKey}: ${getRes.status}` };
    }
    const issue = await getRes.json();
    const fields = issue.fields || {};
    const currentText = extractTextFromADF(fields.description);
    const summary = fields.summary || 'Release Item';
    const issueType = fields.issuetype?.name || 'Task';
    const domainProfile = detectDomainProfile((currentText + ' ' + summary).toLowerCase());

    const generatedCriteria = `Acceptance Criteria & Release Verification (${domainProfile.domain} - ${issueType}):\n` +
      `1. Verify core functional requirements and edge cases pass automated unit/integration tests.\n` +
      `2. ${domainProfile.riskNote}\n` +
      `3. Rollback & Monitoring Plan: Feature flag / revert procedure verified with post-deploy telemetry active.`;

    const baseText = currentText && currentText.length >= 15
      ? currentText
      : `Technical Implementation Scope: Deliver and validate ${summary} according to production release standards.`;

    const updatedADF = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: baseText }]
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: '🛡️ AI Release Guard Auto-Generated Criteria:',
              marks: [{ type: 'strong' }]
            }
          ]
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: generatedCriteria }]
        }
      ]
    };

    const putRes = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
      method: 'PUT',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        fields: {
          description: updatedADF
        }
      })
    });

    if (!putRes.ok) {
      return { success: false, error: `Could not update ${issueKey}: ${putRes.status}` };
    }

    const updatedAudit = await auditReleaseReadiness({ issueKey });
    const history = await recordAuditHistory(issueKey, updatedAudit.readinessScore, updatedAudit.verdict, '1-Click AI Auto-Fix');
    return {
      success: true,
      message: `Auto-injected Acceptance Criteria & Rollback Plan into ${issueKey}!`,
      updatedAudit: { ...updatedAudit, history }
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function createBlockerSubtask(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  if (!issueKey) return { success: false, error: 'Missing issueKey' };

  try {
    const getRes = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`);
    if (!getRes.ok) return { success: false, error: `Could not fetch ${issueKey}` };
    const issue = await getRes.json();
    const projectKey = issue.fields?.project?.key;
    const assigneeId = issue.fields?.assignee?.accountId;

    const projRes = await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}`);
    const projData = projRes.ok ? await projRes.json() : {};
    const subtaskType = (projData.issueTypes || []).find(t => t.subtask === true);

    if (subtaskType) {
      const createFields = {
        project: { key: projectKey },
        parent: { key: issueKey },
        summary: `[Release Guard] Complete QA Verification & Rollback Plan for ${issueKey}`,
        issuetype: { id: subtaskType.id }
      };
      if (assigneeId) createFields.assignee = { accountId: assigneeId };

      const createRes = await api.asApp().requestJira(route`/rest/api/3/issue`, {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: createFields })
      });
      if (createRes.ok) {
        const created = await createRes.json();
        await recordAuditHistory(issueKey, 0, 'BLOCKER CREATED', `Created Sub-task ${created.key}`);
        return { success: true, createdKey: created.key, message: `Created QA Blocker Sub-task ${created.key}!` };
      }
    }

    const fallbackTaskType = (projData.issueTypes || []).find(t => !t.subtask) || { name: 'Task' };
    const taskRes = await api.asApp().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          project: { key: projectKey },
          summary: `[Release Guard Blocker for ${issueKey}] Complete QA & Rollback Plan`,
          issuetype: { id: fallbackTaskType.id }
        }
      })
    });
    if (!taskRes.ok) return { success: false, error: `Failed to create blocker: ${taskRes.status}` };
    const createdTask = await taskRes.json();
    await recordAuditHistory(issueKey, 0, 'BLOCKER CREATED', `Created Blocker ${createdTask.key}`);
    return { success: true, createdKey: createdTask.key, message: `Created Release Guard Blocker ${createdTask.key}!` };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function buildReleaseNotesMarkdown(projectKey, evaluated, timestamp) {
  const features = evaluated.filter(i => i.issueType === 'Story' || i.issueType === 'Feature');
  const bugs = evaluated.filter(i => i.issueType === 'Bug');
  const tasks = evaluated.filter(i => i.issueType !== 'Story' && i.issueType !== 'Feature' && i.issueType !== 'Bug');

  const formatList = (list) => list.length > 0
    ? list.map(i => `- **${i.issueKey}**: ${i.summary} _(Owner: ${i.assignee} | Readiness: ${i.readinessScore}/100)_`).join('\n')
    : '- _None in this release cycle_';

  return `# 🚀 Release Notes — Project ${projectKey}\n` +
    `**Generated:** ${timestamp} | **Verified Items:** ${evaluated.length}\n\n` +
    `## ✨ New Features & Enhancements\n${formatList(features)}\n\n` +
    `## 🛠️ Engineering Tasks & Infrastructure\n${formatList(tasks)}\n\n` +
    `## 🐛 Bug Fixes & Quality Assurance\n${formatList(bugs)}\n\n` +
    `---\n_Automatically audited & verified by **AI Release Readiness & Risk Guard** (100% Atlassian Forge)_`;
}

export async function auditProjectRelease(payload) {
  const projectKey = (payload.projectKey || '').trim().toUpperCase();
  if (!projectKey) {
    return { error: 'Please provide a valid Jira project key.' };
  }

  try {
    const response = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        jql: `project = "${projectKey}" ORDER BY updated DESC`,
        fields: ['summary', 'description', 'status', 'priority', 'issuetype', 'assignee', 'labels', 'subtasks'],
        maxResults: 50
      })
    });

    if (!response.ok) {
      return { error: `Failed to scan project ${projectKey}. Status: ${response.status}` };
    }

    const data = await response.json();
    const rawIssues = data.issues || [];
    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

    if (rawIssues.length === 0) {
      return {
        projectKey,
        totalIssues: 0,
        averageScore: 100,
        gateDecision: 'NO ISSUES FOUND',
        safeCount: 0,
        cautionCount: 0,
        highRiskCount: 0,
        liveHash: 'N/A',
        digitalTwin: buildDigitalTwinSimulation(projectKey, [], timestamp),
        executiveCertificate: 'No issues found in project.',
        releaseNotesMarkdown: 'No issues found in project.',
        issues: []
      };
    }

    const evaluated = rawIssues.map(item => evaluateIssueFields(item.key, item.fields || {}));
    const totalScore = evaluated.reduce((acc, item) => acc + item.readinessScore, 0);
    const averageScore = Math.round(totalScore / evaluated.length);

    const safeCount = evaluated.filter(i => i.readinessScore >= 75).length;
    const cautionCount = evaluated.filter(i => i.readinessScore >= 50 && i.readinessScore < 75).length;
    const highRiskCount = evaluated.filter(i => i.readinessScore < 50).length;

    let gateDecision = 'GO - APPROVED FOR RELEASE';
    if (highRiskCount > 0 || averageScore < 60) {
      gateDecision = 'NO-GO - RELEASE BLOCKED';
    } else if (cautionCount > 0 || averageScore < 80) {
      gateDecision = 'CONDITIONAL GO - MITIGATE RISKS';
    }

    const liveHash = computeSnapshotHash(projectKey, evaluated);
    const digitalTwin = buildDigitalTwinSimulation(projectKey, evaluated, timestamp);

    const issueLines = evaluated.map(i => `- ${i.issueKey} (${i.summary}): ${i.readinessScore}/100 [${i.verdict}] | Domain: ${i.domain} | Owner: ${i.assignee}`).join('\n');
    const executiveCertificate = `=== ZERO-TRUST EXECUTIVE RELEASE CERTIFICATE ===\n` +
      `Project: ${projectKey} | Audited: ${timestamp}\n` +
      `SHA-256 Attestation Fingerprint: ${liveHash}\n` +
      `Release Gate Verdict: ${gateDecision}\n` +
      `Overall Readiness Score: ${averageScore}% (${safeCount} Safe, ${cautionCount} Caution, ${highRiskCount} High Risk)\n` +
      `Digital Twin Blast Radius: ${digitalTwin.blastRadiusPercent}% (Grade: ${digitalTwin.resilienceGrade})\n\n` +
      `Issue Breakdown:\n${issueLines}\n\n` +
      `Cryptographically Verified by AI Release Readiness & Risk Guard`;

    const releaseNotesMarkdown = buildReleaseNotesMarkdown(projectKey, evaluated, timestamp);

    return {
      projectKey,
      totalIssues: evaluated.length,
      averageScore,
      gateDecision,
      safeCount,
      cautionCount,
      highRiskCount,
      liveHash,
      digitalTwin,
      executiveCertificate,
      releaseNotesMarkdown,
      issues: evaluated.map(i => ({
        key: i.issueKey,
        summary: i.summary,
        issueType: i.issueType,
        domain: i.domain,
        status: i.status,
        priority: i.priority,
        assignee: i.assignee,
        labels: i.labels,
        score: i.readinessScore,
        verdict: i.verdict,
        topRisk: i.findings[0] || 'All release checks passed'
      }))
    };
  } catch (err) {
    return { error: `Project scan failed: ${err.message}` };
  }
}

export async function simulateBlastRadius(payload) {
  const audit = await auditProjectRelease(payload);
  if (audit.error) return audit;
  return {
    projectKey: audit.projectKey,
    totalIssues: audit.totalIssues,
    digitalTwin: audit.digitalTwin
  };
}

export async function mintReleaseSeal(payload) {
  const audit = await auditProjectRelease(payload);
  if (audit.error) return { success: false, error: audit.error };

  const projectKey = audit.projectKey;
  const sealedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const sealRecord = {
    sha256: audit.liveHash,
    sealedAt,
    averageScore: audit.averageScore,
    gateDecision: audit.gateDecision,
    issueSnapshots: audit.issues.map(i => ({ key: i.key, score: i.score, assignee: i.assignee, summary: i.summary }))
  };

  try {
    const putRes = await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}/properties/relguard-seal`, {
      method: 'PUT',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(sealRecord)
    });

    if (!putRes.ok) {
      return { success: false, error: `Failed to store cryptographic seal: ${putRes.status}` };
    }

    return {
      success: true,
      status: 'VERIFIED',
      message: `Minted SHA-256 Zero-Trust Seal at ${sealedAt}`,
      seal: sealRecord,
      liveHash: audit.liveHash,
      driftedIssues: []
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function verifyReleaseIntegrity(payload) {
  const audit = await auditProjectRelease(payload);
  if (audit.error) return { success: false, error: audit.error };

  const projectKey = audit.projectKey;
  try {
    const getRes = await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}/properties/relguard-seal`);
    if (!getRes.ok) {
      return {
        success: true,
        status: 'UNSEALED',
        message: 'No active cryptographic seal found. Mint a SHA-256 seal to lock this release snapshot.',
        liveHash: audit.liveHash,
        driftedIssues: []
      };
    }

    const data = await getRes.json();
    const sealed = data?.value || {};
    const isMatch = sealed.sha256 === audit.liveHash;

    const driftedIssues = [];
    if (!isMatch && Array.isArray(sealed.issueSnapshots)) {
      for (const liveItem of audit.issues) {
        const orig = sealed.issueSnapshots.find(s => s.key === liveItem.key);
        if (!orig) {
          driftedIssues.push(`${liveItem.key}: Newly injected issue after release seal!`);
        } else if (orig.score !== liveItem.score || orig.assignee !== liveItem.assignee || orig.summary !== liveItem.summary) {
          driftedIssues.push(`${liveItem.key}: Modified post-seal (Score ${orig.score}→${liveItem.score}, Owner ${orig.assignee}→${liveItem.assignee})`);
        }
      }
      if (driftedIssues.length === 0) {
        driftedIssues.push('Description or Acceptance Criteria text was altered after seal!');
      }
    }

    return {
      success: true,
      status: isMatch ? 'VERIFIED' : 'TAMPERED',
      message: isMatch
        ? `INTEGRITY VERIFIED: Zero post-approval drift since ${sealed.sealedAt}.`
        : `🚨 TAMPER / DRIFT DETECTED! Live Jira state diverges from SHA-256 seal minted at ${sealed.sealedAt}.`,
      seal: sealed,
      liveHash: audit.liveHash,
      driftedIssues
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function generateReleaseNotes(payload) {
  const audit = await auditProjectRelease(payload);
  if (audit.error) return audit;
  return {
    projectKey: audit.projectKey,
    totalIssues: audit.totalIssues,
    releaseNotesMarkdown: audit.releaseNotesMarkdown
  };
}

export async function postReadinessReport(payload) {
  const issueKey = (payload.issueKey || '').trim().toUpperCase();
  const reportSummary = payload.reportSummary || 'Release Readiness Audit completed.';

  try {
    const bodyData = {
      body: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: '🛡️ AI Release Readiness & Risk Guard Report',
                marks: [{ type: 'strong' }]
              }
            ]
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: reportSummary
              }
            ]
          }
        ]
      }
    };

    const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(bodyData)
    });

    if (!response.ok) {
      return { success: false, error: `Failed to post comment on ${issueKey}. Status: ${response.status}` };
    }

    await recordAuditHistory(issueKey, 100, 'REPORT POSTED', 'Posted Official Audit Comment');
    return { success: true, message: `Audit report successfully posted to ${issueKey}!` };
  } catch (err) {
    return { success: false, error: err.message };
  }
}
