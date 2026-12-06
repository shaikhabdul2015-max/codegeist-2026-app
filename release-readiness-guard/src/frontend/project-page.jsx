import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Heading, Text, Strong, Badge, Button, Stack, Box, SectionMessage, Spinner, TextArea, ProgressBar, Tabs, TabList, Tab, TabPanel } from '@forge/react';
import { invoke } from '@forge/bridge';

const POLICIES = {
  strict: { label: 'Strict Enterprise (90%+ & Zero AI Rubber-Stamp)', minAvg: 90, allowUnverifiedAi: false },
  standard: { label: 'Standard Release (75%+)', minAvg: 75, allowUnverifiedAi: true },
  hotfix: { label: 'Emergency Hotfix (60%+)', minAvg: 60, allowUnverifiedAi: true }
};

const ProjectCommandCenter = () => {
  const [report, setReport] = useState(null);
  const [sealState, setSealState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [policyKey, setPolicyKey] = useState('strict');
  const [statusMsg, setStatusMsg] = useState('');

  const loadAll = async () => {
    setLoading(true);
    const [res, verifyRes] = await Promise.all([invoke('runProjectAudit'), invoke('verifySeal')]);
    setReport(res); setSealState(verifyRes); setLoading(false);
  };
  useEffect(() => { loadAll(); }, []);

  const exec = async (fn, payload, msg) => {
    setBusy(true); setStatusMsg('');
    const res = await invoke(fn, payload);
    setBusy(false);
    if (fn === 'mintSeal' || fn === 'verifySeal') setSealState(res); else await loadAll();
    setStatusMsg(msg || res.message || '');
  };

  if (loading) return <Stack space="space.150"><Spinner size="large" /><Text>Loading AegisGate AI Command Center...</Text></Stack>;
  if (!report || report.error) return <SectionMessage appearance="error"><Text>{report?.error || 'Error'}</Text></SectionMessage>;

  const pol = POLICIES[policyKey];
  let gate = 'GO - APPROVED FOR RELEASE';
  if (report.highRiskCount > 0 || report.averageScore < pol.minAvg - 15) gate = `NO-GO - BLOCKED BY ${pol.label.toUpperCase()}`;
  else if (!pol.allowUnverifiedAi && report.unverifiedAiCount > 0) gate = `NO-GO - ${report.unverifiedAiCount} AI RUBBER-STAMP ITEM(S) UNVERIFIED`;
  else if (report.averageScore < pol.minAvg) gate = `CONDITIONAL GO - BELOW ${pol.minAvg}% THRESHOLD`;

  const gateApp = gate.startsWith('GO') ? 'confirmation' : gate.startsWith('CONDITIONAL') ? 'warning' : 'error';
  const fixable = report.issues.filter(i => i.score < 100 && !i.aiUnverified).map(i => i.key);
  const unverifiedAi = report.issues.filter(i => i.aiUnverified).map(i => i.key);
  const unassigned = report.issues.filter(i => i.assignee === 'Unassigned').map(i => i.key);
  const twin = report.digitalTwin || {};

  return (
    <Stack space="space.200">
      <Heading as="h2">AegisGate AI Command Center — Project {report.projectKey}</Heading>
      <SectionMessage appearance={gateApp} title={`Release Gate Verdict: ${gate}`}>
        <Stack space="space.075">
          <Text><Strong>Readiness: {report.averageScore}%</Strong> ({report.totalIssues} issues) | Safe: {report.safeCount} | High Risk: {report.highRiskCount} | Unverified AI: {report.unverifiedAiCount}</Text>
          <ProgressBar appearance={gate.startsWith('GO') ? 'success' : 'default'} ariaLabel="Readiness" value={report.averageScore / 100} />
        </Stack>
      </SectionMessage>
      <Stack space="space.075">
        <Text><Strong>Governance Policy Simulator:</Strong> {pol.label}</Text>
        <Stack space="space.075">
          <Button appearance={policyKey === 'strict' ? 'primary' : 'default'} onClick={() => setPolicyKey('strict')}>Strict Enterprise (90%+ & Human Sign-Off)</Button>
          <Button appearance={policyKey === 'standard' ? 'primary' : 'default'} onClick={() => setPolicyKey('standard')}>Standard (75%+)</Button>
          <Button appearance={policyKey === 'hotfix' ? 'primary' : 'default'} onClick={() => setPolicyKey('hotfix')}>Emergency Hotfix (60%+)</Button>
        </Stack>
      </Stack>
      {statusMsg && <Text><Strong>{statusMsg}</Strong></Text>}
      <Tabs id="aegisgate-tabs">
        <TabList><Tab>Release Gate</Tab><Tab>Digital Twin & Chaos</Tab><Tab>Zero-Trust Seal</Tab><Tab>Release Notes</Tab></TabList>
        <TabPanel>
          <Stack space="space.150">
            <Stack space="space.100">
              <Button appearance="primary" onClick={loadAll}>Re-Scan Project</Button>
              {unverifiedAi.length > 0 && <Button appearance="warning" isDisabled={busy} onClick={() => exec('humanSignOffBatch', { issueKeys: unverifiedAi }, `Verified human sign-off for ${unverifiedAi.length} AI issue(s)!`)}>Human Sign-Off All {unverifiedAi.length} AI Issue(s)</Button>}
              {fixable.length > 0 && <Button appearance="default" isDisabled={busy} onClick={() => exec('autoFixBatch', { issueKeys: fixable }, `Auto-fixed ${fixable.length} issue(s)!`)}>Auto-Fix {fixable.length} Incomplete Issue(s)</Button>}
              {unassigned.length > 0 && <Button appearance="default" isDisabled={busy} onClick={() => exec('autoAssignBatch', { issueKeys: unassigned }, `Assigned ${unassigned.length} issue(s)!`)}>Auto-Assign {unassigned.length} Unassigned Issue(s)</Button>}
            </Stack>
            {report.issues.map((item) => (
              <Box key={item.key} padding="space.150">
                <Stack space="space.075">
                  <Text><Strong>{item.key}: {item.summary}</Strong> — <Badge appearance={item.score >= 75 ? 'added' : 'removed'}>{item.score}/100 ({item.verdict})</Badge> {item.aiUnverified && <Badge appearance="moved">AI UNVERIFIED</Badge>}</Text>
                  <Text>Domain: {item.domain} | Owner: {item.assignee} | Finding: {item.topRisk}</Text>
                  <Stack space="space.075">
                    {item.aiUnverified && <Button appearance="primary" isDisabled={busy} onClick={() => exec('humanSignOffKey', { issueKey: item.key })}>Human Sign-Off {item.key}</Button>}
                    {item.score < 100 && !item.aiUnverified && <Button appearance="default" isDisabled={busy} onClick={() => exec('autoFixIssueKey', { issueKey: item.key })}>Auto-Fix {item.key}</Button>}
                  </Stack>
                </Stack>
              </Box>
            ))}
          </Stack>
        </TabPanel>
        <TabPanel>
          <Stack space="space.150">
            <SectionMessage appearance={twin.blastRadiusPercent > 45 ? 'error' : 'confirmation'} title={`Resilience Grade: ${twin.resilienceGrade}`}><Text>Epicenter: {twin.epicenterKey} ({twin.epicenterDomain}) | Blast Radius: {twin.blastRadiusPercent}% | MTTR: {twin.estimatedMttrMinutes} mins</Text></SectionMessage>
            {(twin.cascadeChains || []).map((c, i) => <Text key={i}>{c}</Text>)}
            <TextArea isReadOnly value={twin.runbookSteps || ''} />
          </Stack>
        </TabPanel>
        <TabPanel>
          <Stack space="space.150">
            {sealState && <SectionMessage appearance={sealState.status === 'VERIFIED' ? 'confirmation' : 'warning'} title={`Integrity: ${sealState.status}`}><Text>{sealState.message}</Text></SectionMessage>}
            <Text><Strong>Live SHA-256:</Strong> {report.liveHash}</Text>
            <Stack space="space.100">
              <Button appearance="primary" isDisabled={busy} onClick={() => exec('mintSeal')}>Mint SHA-256 Release Seal</Button>
              <Button appearance="default" isDisabled={busy} onClick={() => exec('verifySeal')}>Verify Seal Integrity</Button>
            </Stack>
            <TextArea isReadOnly value={report.executiveCertificate} />
          </Stack>
        </TabPanel>
        <TabPanel><Stack space="space.100"><TextArea isReadOnly value={report.releaseNotesMarkdown} /></Stack></TabPanel>
      </Tabs>
    </Stack>
  );
};
ForgeReconciler.render(<React.StrictMode><ProjectCommandCenter /></React.StrictMode>);
