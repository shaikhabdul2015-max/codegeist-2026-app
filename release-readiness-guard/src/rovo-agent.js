import api, { route } from '@forge/api';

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
    const updated = [entry, ...existing].slice(0, 5);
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

function evaluateIssueFields(issueKey, fields) {
  const summary = fields.summary || 'No summary';
  const descriptionText = extractTextFromADF(fields.description);
  const status = fields.status?.name || 'Unknown';
  const priority = fields.priority?.name || 'Medium';
  const issueType = fields.issuetype?.name || 'Task';
  const assignee = fields.assignee?.displayName || 'Unassigned';
  const labels = fields.labels || [];
  const subtasks = fields.subtasks || [];

  let score = 100;
  const findings = [];
  const passedChecks = [];

  if (!descriptionText || descriptionText.length < 30) {
    score -= 25;
    findings.push('CRITICAL: Missing or insufficient technical description (< 30 chars).');
  } else {
    passedChecks.push('Detailed technical description present.');
  }

  const lowerAll = (descriptionText + ' ' + summary).toLowerCase();
  if (!lowerAll.includes('accept') && !lowerAll.includes('criteria') && !lowerAll.includes('verify') && !lowerAll.includes('test')) {
    score -= 25;
    findings.push('HIGH RISK: Missing Acceptance Criteria or QA Verification steps.');
  } else {
    passedChecks.push('Acceptance Criteria & verification steps defined.');
  }

  if (!lowerAll.includes('rollback') && !lowerAll.includes('security') && !lowerAll.includes('checkout') && !lowerAll.includes('monitor') && !lowerAll.includes('fallback')) {
    score -= 10;
    findings.push('GOVERNANCE: No Rollback, Monitoring, or Security safeguard mentioned.');
  } else {
    passedChecks.push('Rollback / operational safeguard documented.');
  }

  if (assignee === 'Unassigned') {
    score -= 15;
    findings.push('OWNERSHIP: Issue is Unassigned (no release owner).');
  } else {
    passedChecks.push(`Assigned to ${assignee}.`);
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
    targetLabel,
    readinessScore: score,
    verdict,
    findings,
    passedChecks,
    existingDescription: descriptionText
  };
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

    const generatedCriteria = `Acceptance Criteria & Release Verification (${issueType} - ${summary}):\n` +
      `1. Verify core functional requirements and edge cases pass automated unit/integration tests.\n` +
      `2. Confirm security validation, error handling, and performance thresholds in staging.\n` +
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

    if (rawIssues.length === 0) {
      return {
        projectKey,
        totalIssues: 0,
        averageScore: 100,
        gateDecision: 'NO ISSUES FOUND',
        safeCount: 0,
        cautionCount: 0,
        highRiskCount: 0,
        executiveCertificate: 'No issues found in project.',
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

    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    const issueLines = evaluated.map(i => `- ${i.issueKey} (${i.summary}): ${i.readinessScore}/100 [${i.verdict}] | Owner: ${i.assignee}`).join('\n');
    const executiveCertificate = `=== EXECUTIVE RELEASE READINESS CERTIFICATE ===\n` +
      `Project: ${projectKey} | Audited: ${timestamp}\n` +
      `Release Gate Verdict: ${gateDecision}\n` +
      `Overall Readiness Score: ${averageScore}% (${safeCount} Safe, ${cautionCount} Caution, ${highRiskCount} High Risk)\n\n` +
      `Issue Breakdown:\n${issueLines}\n` +
      `Verified by AI Release Readiness & Risk Guard (100% Atlassian Forge)`;

    return {
      projectKey,
      totalIssues: evaluated.length,
      averageScore,
      gateDecision,
      safeCount,
      cautionCount,
      highRiskCount,
      executiveCertificate,
      issues: evaluated.map(i => ({
        key: i.issueKey,
        summary: i.summary,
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
