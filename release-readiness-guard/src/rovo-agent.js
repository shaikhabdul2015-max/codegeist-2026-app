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
    const fields = issue.fields || {};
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
      score -= 30;
      findings.push('CRITICAL: Missing or insufficient issue description (< 30 characters).');
    } else {
      passedChecks.push('Detailed description is present.');
    }

    const lowerDesc = (descriptionText + ' ' + summary).toLowerCase();
    if (!lowerDesc.includes('accept') && !lowerDesc.includes('test') && !lowerDesc.includes('verify') && !lowerDesc.includes('criteria')) {
      score -= 25;
      findings.push('HIGH RISK: No Acceptance Criteria or Testing/Verification steps detected.');
    } else {
      passedChecks.push('Acceptance criteria or verification steps found.');
    }

    if (assignee === 'Unassigned') {
      score -= 15;
      findings.push('WARNING: Issue has no accountable owner (Unassigned).');
    } else {
      passedChecks.push(`Assigned to ${assignee}.`);
    }

    if ((priority === 'Highest' || priority === 'High') && status.toLowerCase() !== 'done') {
      score -= 15;
      findings.push(`ELEVATED RISK: High/Highest priority ${issueType} is still in '${status}' status.`);
    }

    const openSubtasks = subtasks.filter(st => st.fields?.status?.name?.toLowerCase() !== 'done');
    if (openSubtasks.length > 0) {
      score -= 15;
      findings.push(`BLOCKER: ${openSubtasks.length} open sub-task(s) are not yet completed.`);
    } else if (subtasks.length > 0) {
      passedChecks.push('All sub-tasks are completed.');
    }

    score = Math.max(0, score);
    const verdict = score >= 75 ? 'SAFE TO SHIP' : score >= 50 ? 'CAUTION - REVIEW NEEDED' : 'HIGH RISK - DO NOT SHIP';

    return {
      issueKey,
      summary,
      issueType,
      status,
      priority,
      assignee,
      labels,
      readinessScore: score,
      verdict,
      findings,
      passedChecks
    };
  } catch (err) {
    return { error: `Audit failed for ${issueKey}: ${err.message}` };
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

    return { success: true, message: `Audit report successfully posted to ${issueKey}!` };
  } catch (err) {
    return { success: false, error: err.message };
  }
}
