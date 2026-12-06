import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Heading, Text, Strong, Badge, Button, Stack, Box, SectionMessage, Spinner, TextArea, ProgressBar, Tabs, TabList, Tab, TabPanel } from '@forge/react';
import { invoke } from '@forge/bridge';

const POLICIES = {
  standard: { label: 'Standard Release (75%+)', minAvg: 75, allowHighRisk: false },
  strict: { label: 'Strict Enterprise / FinTech (90%+)', minAvg: 90, allowHighRisk: false },
  hotfix: { label: 'Emergency Hotfix (60%+)', minAvg: 60, allowHighRisk: true }
};

const ProjectCommandCenter = () => {
  const [report, setReport] = useState(null);
  const [sealState, setSealState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sealing, setSealing] = useState(false);
  const [policyKey, setPolicyKey] = useState('standard');
  const [fixingKey, setFixingKey] = useState('');
  const [assigningKey, setAssigningKey] = useState('');
  const [batchFixing, setBatchFixing] = useState(false);
  const [batchAssigning, setBatchAssigning] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const loadProjectAudit = async () => {
    setLoading(true);
    setStatusMsg('');
    const [res, verifyRes] = await Promise.all([
      invoke('runProjectAudit'),
      invoke('verifySeal')
    ]);
    setReport(res);
    setSealState(verifyRes);
    setLoading(false);
  };

  useEffect(() => {
    loadProjectAudit();
  }, []);

  const handleMintSeal = async () => {
    setSealing(true);
    const res = await invoke('mintSeal');
    setSealing(false);
    if (res.success) {
      setSealState(res);
      setStatusMsg('Cryptographic SHA-256 Release Seal minted and locked!');
    } else {
      setStatusMsg(`Error: ${res.error}`);
    }
  };

  const handleVerifySeal = async () => {
    setSealing(true);
    const res = await invoke('verifySeal');
    setSealing(false);
    setSealState(res);
  };

  const handleQuickFix = async (issueKey) => {
    setFixingKey(issueKey);
    setStatusMsg('');
    const res = await invoke('autoFixIssueKey', { issueKey });
    setFixingKey('');
    if (res.success) {
      setStatusMsg(`Auto-fixed ${issueKey}! Refreshing release gate...`);
      await loadProjectAudit();
    } else {
      setStatusMsg(`Error: ${res.error}`);
    }
  };

  const handleQuickAssign = async (issueKey) => {
    setAssigningKey(issueKey);
    setStatusMsg('');
    const res = await invoke('autoAssignIssueKey', { issueKey });
    setAssigningKey('');
    if (res.success) {
      setStatusMsg(res.message);
      await loadProjectAudit();
    } else {
      setStatusMsg(`Error: ${res.error}`);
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
      setStatusMsg(`Batch Auto-Fixed ${res.fixedCount} issue(s) across project ${report.projectKey}!`);
      await loadProjectAudit();
    }
  };

  const handleBatchAssign = async () => {
    if (!report) return;
    const targets = report.issues.filter(i => i.assignee === 'Unassigned').map(i => i.key);
    if (targets.length === 0) return;
    setBatchAssigning(true);
    setStatusMsg('');
    const res = await invoke('autoAssignBatch', { issueKeys: targets });
    setBatchAssigning(false);
    if (res.success) {
      setStatusMsg(`Assigned ${res.assignedCount} unassigned issue(s) to you!`);
      await loadProjectAudit();
    }
  };

  if (loading) {
    return (
      <Stack space="space.150">
        <Spinner size="large" />
        <Text>Running Digital Twin Blast-Radius & Cryptographic Release Audit...</Text>
      </Stack>
    );
  }

  if (!report || report.error) {
    return <SectionMessage appearance="error"><Text>{report?.error || 'Failed to load project release report.'}</Text></SectionMessage>;
  }

  const activePolicy = POLICIES[policyKey];
  let dynamicGate = 'GO - APPROVED FOR RELEASE';
  if ((!activePolicy.allowHighRisk && report.highRiskCount > 0) || report.averageScore < activePolicy.minAvg - 15) {
    dynamicGate = `NO-GO - BLOCKED BY ${activePolicy.label.toUpperCase()}`;
  } else if (report.averageScore < activePolicy.minAvg) {
    dynamicGate = `CONDITIONAL GO - BELOW ${activePolicy.minAvg}% THRESHOLD`;
  }

  const gateAppearance = dynamicGate.startsWith('GO')
    ? 'confirmation'
    : dynamicGate.startsWith('CONDITIONAL')
    ? 'warning'
    : 'error';

  const fixableCount = report.issues.filter(i => i.score < 100).length;
  const unassignedCount = report.issues.filter(i => i.assignee === 'Unassigned').length;
  const twin = report.digitalTwin || {};

  return (
    <Stack space="space.200">
      <Heading as="h2">AegisGate AI Command Center — Project {report.projectKey}</Heading>

      <SectionMessage appearance={gateAppearance} title={`Release Gate Verdict: ${dynamicGate}`}>
        <Stack space="space.075">
          <Text>
            <Strong>Overall Project Readiness: {report.averageScore}%</Strong> across {report.totalIssues} issue(s) —{' '}
            Safe: {report.safeCount} | Caution: {report.cautionCount} | High Risk: {report.highRiskCount}
          </Text>
          <ProgressBar appearance={dynamicGate.startsWith('GO') ? 'success' : 'default'} ariaLabel="Project Readiness Progress" value={report.averageScore / 100} />
        </Stack>
      </SectionMessage>

      <Box>
        <Stack space="space.075">
          <Text><Strong>Active Governance Policy Simulator:</Strong> {activePolicy.label}</Text>
          <Stack space="space.075">
            <Button appearance={policyKey === 'standard' ? 'primary' : 'default'} onClick={() => setPolicyKey('standard')}>Standard (75%+)</Button>
            <Button appearance={policyKey === 'strict' ? 'primary' : 'default'} onClick={() => setPolicyKey('strict')}>Strict Enterprise (90%+)</Button>
            <Button appearance={policyKey === 'hotfix' ? 'primary' : 'default'} onClick={() => setPolicyKey('hotfix')}>Emergency Hotfix (60%+)</Button>
          </Stack>
        </Stack>
      </Box>

      {statusMsg && <Text><Strong>{statusMsg}</Strong></Text>}

      <Tabs id="command-center-tabs">
        <TabList>
          <Tab>Release Gate</Tab>
          <Tab>Digital Twin & Chaos</Tab>
          <Tab>Zero-Trust Seal</Tab>
          <Tab>Release Notes</Tab>
        </TabList>

        <TabPanel>
          <Stack space="space.150">
            <Stack space="space.100">
              <Button appearance="primary" onClick={loadProjectAudit}>Re-Scan Entire Project</Button>
              {fixableCount > 0 && (
                <Button appearance="default" isDisabled={batchFixing} onClick={handleBatchFix}>
                  {batchFixing ? 'Running Batch Remediation...' : `Auto-Fix All ${fixableCount} Incomplete Issue(s)`}
                </Button>
              )}
              {unassignedCount > 0 && (
                <Button appearance="default" isDisabled={batchAssigning} onClick={handleBatchAssign}>
                  {batchAssigning ? 'Assigning Owners...' : `Auto-Assign All ${unassignedCount} Unassigned Issue(s)`}
                </Button>
              )}
            </Stack>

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
                      <Text>Domain: <Strong>{item.domain}</Strong> | Status: {item.status} | Owner: {item.assignee}</Text>
                      <Text>Top Finding: {item.topRisk}</Text>
                      <Stack space="space.075">
                        {item.score < 100 && (
                          <Button
                            appearance="default"
                            isDisabled={fixingKey === item.key}
                            onClick={() => handleQuickFix(item.key)}
                          >
                            {fixingKey === item.key ? `Fixing ${item.key}...` : `Auto-Fix ${item.key}`}
                          </Button>
                        )}
                        {item.assignee === 'Unassigned' && (
                          <Button
                            appearance="subtle"
                            isDisabled={assigningKey === item.key}
                            onClick={() => handleQuickAssign(item.key)}
                          >
                            {assigningKey === item.key ? `Assigning ${item.key}...` : `Assign ${item.key} to Me`}
                          </Button>
                        )}
                      </Stack>
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          </Stack>
        </TabPanel>

        <TabPanel>
          <Stack space="space.150">
            <Heading as="h3">Predictive Release Digital Twin & Blast-Radius Simulator</Heading>
            <SectionMessage appearance={twin.blastRadiusPercent > 45 ? 'error' : twin.blastRadiusPercent > 20 ? 'warning' : 'confirmation'} title={`Resilience Grade: ${twin.resilienceGrade}`}>
              <Text>
                <Strong>Failure Epicenter:</Strong> {twin.epicenterKey} ({twin.epicenterDomain}) |{' '}
                <Strong>Simulated Blast Radius:</Strong> {twin.blastRadiusPercent}% |{' '}
                <Strong>Est. Recovery (MTTR):</Strong> {twin.estimatedMttrMinutes} mins
              </Text>
            </SectionMessage>

            <Stack space="space.050">
              <Text><Strong>Simulated Cascading Failure Dependency Graph:</Strong></Text>
              {Array.isArray(twin.cascadeChains) && twin.cascadeChains.map((chain, idx) => (
                <Text key={idx}>{chain}</Text>
              ))}
            </Stack>

            <Stack space="space.075">
              <Text><Strong>Executable Canary Rollout & Instant Rollback Runbook:</Strong></Text>
              <TextArea isReadOnly value={twin.runbookSteps || ''} />
            </Stack>
          </Stack>
        </TabPanel>

        <TabPanel>
          <Stack space="space.150">
            <Heading as="h3">Zero-Trust SHA-256 Cryptographic Release Seal & Tamper Detector</Heading>
            {sealState && (
              <SectionMessage
                appearance={sealState.status === 'VERIFIED' ? 'confirmation' : sealState.status === 'TAMPERED' ? 'error' : 'information'}
                title={`Cryptographic Integrity Status: ${sealState.status}`}
              >
                <Text>{sealState.message}</Text>
              </SectionMessage>
            )}

            <Box>
              <Text><Strong>Live Snapshot SHA-256 Hash:</Strong> {report.liveHash}</Text>
              {sealState?.seal?.sha256 && (
                <Text><Strong>Sealed Attestation Hash:</Strong> {sealState.seal.sha256}</Text>
              )}
            </Box>

            {Array.isArray(sealState?.driftedIssues) && sealState.driftedIssues.length > 0 && (
              <Stack space="space.050">
                <Text><Strong>Detected Post-Approval Drift / Tampering:</Strong></Text>
                {sealState.driftedIssues.map((d, i) => (
                  <Text key={i}>• {d}</Text>
                ))}
              </Stack>
            )}

            <Stack space="space.100">
              <Button appearance="primary" isDisabled={sealing} onClick={handleMintSeal}>
                {sealing ? 'Cryptographically Sealing...' : 'Mint SHA-256 Release Seal'}
              </Button>
              <Button appearance="default" isDisabled={sealing} onClick={handleVerifySeal}>
                Verify Seal Integrity (Detect Drift)
              </Button>
            </Stack>

            <Stack space="space.075">
              <Text><Strong>Cryptographic Executive Release Certificate:</Strong></Text>
              <TextArea isReadOnly value={report.executiveCertificate} />
            </Stack>
          </Stack>
        </TabPanel>

        <TabPanel>
          <Stack space="space.100">
            <Heading as="h3">Auto-Generated Stakeholder Release Notes (Markdown)</Heading>
            <Text>Ready to copy-paste into Confluence, Slack, or GitHub Releases:</Text>
            <TextArea isReadOnly value={report.releaseNotesMarkdown} />
          </Stack>
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ProjectCommandCenter />
  </React.StrictMode>
);
