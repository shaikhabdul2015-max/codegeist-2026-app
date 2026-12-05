import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Heading, Text, Strong, Badge, Button, Stack, Box, SectionMessage, Spinner, TextArea } from '@forge/react';
import { invoke } from '@forge/bridge';

const ProjectCommandCenter = () => {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fixingKey, setFixingKey] = useState('');
  const [batchFixing, setBatchFixing] = useState(false);
  const [showCert, setShowCert] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const loadProjectAudit = async () => {
    setLoading(true);
    setStatusMsg('');
    const res = await invoke('runProjectAudit');
    setReport(res);
    setLoading(false);
  };

  useEffect(() => {
    loadProjectAudit();
  }, []);

  const handleQuickFix = async (issueKey) => {
    setFixingKey(issueKey);
    setStatusMsg('');
    const res = await invoke('autoFixIssueKey', { issueKey });
    setFixingKey('');
    if (res.success) {
      setStatusMsg(`✨ Auto-fixed ${issueKey}! Refreshing project release gate...`);
      await loadProjectAudit();
    } else {
      setStatusMsg(`❌ ${res.error}`);
    }
  };

  const handleBatchFix = async () => {
    if (!report) return;
    const targets = report.issues.filter(i => i.score < 100).map(i => i.key);
    if (targets.length === 0) return;
    setBatchFixing(true);
    setStatusMsg('');
    const res = await invoke('autoFixBatch', { issueKeys: targets });
    setBatchFixing(false);
    if (res.success) {
      setStatusMsg(`⚡ Batch Auto-Fixed ${res.fixedCount} issue(s) across project ${report.projectKey}!`);
      await loadProjectAudit();
    }
  };

  if (loading) {
    return (
      <Stack space="space.150">
        <Spinner size="large" />
        <Text>Scanning all project issues for Release Gate Readiness...</Text>
      </Stack>
    );
  }

  if (!report || report.error) {
    return <SectionMessage appearance="error"><Text>{report?.error || 'Failed to load project release report.'}</Text></SectionMessage>;
  }

  const gateAppearance = report.gateDecision.startsWith('GO')
    ? 'confirmation'
    : report.gateDecision.startsWith('CONDITIONAL')
    ? 'warning'
    : 'error';

  const fixableCount = report.issues.filter(i => i.score < 100).length;

  return (
    <Stack space="space.200">
      <Heading as="h2">🛡️ AI Release Command Center — Project {report.projectKey}</Heading>

      <SectionMessage appearance={gateAppearance} title={`Release Gate Verdict: ${report.gateDecision}`}>
        <Text>
          <Strong>Overall Project Readiness: {report.averageScore}%</Strong> across {report.totalIssues} issue(s) —{' '}
          Safe: {report.safeCount} | Caution: {report.cautionCount} | High Risk: {report.highRiskCount}
        </Text>
      </SectionMessage>

      <Stack space="space.100">
        <Button appearance="primary" onClick={loadProjectAudit}>🔄 Re-Scan Entire Project</Button>
        {fixableCount > 0 && (
          <Button appearance="default" isDisabled={batchFixing} onClick={handleBatchFix}>
            {batchFixing ? 'Running Batch Remediation...' : `⚡ Auto-Fix All ${fixableCount} Incomplete Issue(s)`}
          </Button>
        )}
        <Button appearance="subtle" onClick={() => setShowCert(!showCert)}>
          {showCert ? 'Hide Executive Release Certificate' : '📋 View Executive Release Sign-Off Certificate'}
        </Button>
      </Stack>

      {statusMsg && <Text><Strong>{statusMsg}</Strong></Text>}

      {showCert && (
        <Box padding="space.150">
          <Stack space="space.100">
            <Text><Strong>📋 Official Release Readiness Sign-Off Certificate</Strong></Text>
            <TextArea isReadOnly value={report.executiveCertificate} />
          </Stack>
        </Box>
      )}

      <Heading as="h3">Issue-by-Issue Release Risk Breakdown</Heading>

      <Stack space="space.150">
        {report.issues.map((item) => {
          const badgeTone = item.score >= 75 ? 'added' : item.score >= 50 ? 'moved' : 'removed';
          return (
            <Box key={item.key} padding="space.150">
              <Stack space="space.075">
                <Text>
                  <Strong>{item.key}: {item.summary}</Strong> — <Badge appearance={badgeTone}>{item.score}/100 ({item.verdict})</Badge>
                </Text>
                <Text>Status: {item.status} | Priority: {item.priority} | Owner: {item.assignee}</Text>
                <Text>Top Finding: {item.topRisk}</Text>
                {item.score < 100 && (
                  <Box>
                    <Button
                      appearance="default"
                      isDisabled={fixingKey === item.key}
                      onClick={() => handleQuickFix(item.key)}
                    >
                      {fixingKey === item.key ? `Fixing ${item.key}...` : `✨ Auto-Fix ${item.key}`}
                    </Button>
                  </Box>
                )}
              </Stack>
            </Box>
          );
        })}
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ProjectCommandCenter />
  </React.StrictMode>
);
