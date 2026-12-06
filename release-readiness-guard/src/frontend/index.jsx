import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Text, Strong, Badge, Button, Stack, Box, SectionMessage, Spinner, ProgressBar } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState('');

  const fetchAudit = async () => { setLoading(true); setActionMsg(''); setAudit(await invoke('runAudit')); setLoading(false); };
  useEffect(() => { fetchAudit(); }, []);

  const runAction = async (fn, payload) => {
    setBusy(true); setActionMsg('');
    const res = await invoke(fn, payload);
    setBusy(false);
    if (res.updatedAudit) setAudit(res.updatedAudit); else await fetchAudit();
    setActionMsg(res.success ? res.message : `Error: ${res.error}`);
  };

  if (loading) return <Stack space="space.100"><Spinner size="medium" /><Text>Running AegisGate AI Audit...</Text></Stack>;
  if (!audit || audit.error) return <SectionMessage appearance="error"><Text>{audit?.error || 'Audit error'}</Text></SectionMessage>;
  const badge = audit.readinessScore >= 75 ? 'added' : audit.readinessScore >= 50 ? 'moved' : 'removed';

  return (
    <Stack space="space.150">
      <Box>
        <Text><Strong>Readiness Score: {audit.readinessScore}/100</Strong> <Badge appearance={badge}>{audit.verdict}</Badge></Text>
        <ProgressBar appearance={audit.readinessScore >= 75 ? 'success' : 'default'} ariaLabel="Score" value={audit.readinessScore / 100} />
        <Text>Domain: <Strong>{audit.domain}</Strong> | Tag: <Strong>{audit.targetLabel}</Strong></Text>
      </Box>
      {audit.aiUnverified && (
        <SectionMessage appearance="warning" title="AI Complacency / Rubber-Stamp Blocker">
          <Text>AI-generated criteria detected! Human engineering review & sign-off is required before release.</Text>
        </SectionMessage>
      )}
      {audit.findings.length > 0 ? (
        <SectionMessage appearance={audit.readinessScore < 50 ? 'error' : 'warning'} title="Detected Release Risks">
          <Stack space="space.050">{audit.findings.map((item, i) => <Text key={i}>• {item}</Text>)}</Stack>
        </SectionMessage>
      ) : (
        <SectionMessage appearance="confirmation" title="All Release & Human Checks Passed">
          <Text>Verified by human governance & ready for production release.</Text>
        </SectionMessage>
      )}
      <Stack space="space.100">
        {audit.aiUnverified && <Button appearance="primary" isDisabled={busy} onClick={() => runAction('humanSignOff')}>Human Sign-Off (Verify AI Criteria)</Button>}
        {audit.readinessScore < 100 && !audit.hasAiContent && <Button appearance="primary" isDisabled={busy} onClick={() => runAction('autoFix')}>1-Click AI Auto-Fix (Add Criteria)</Button>}
        {audit.assignee === 'Unassigned' && <Button appearance="default" isDisabled={busy} onClick={() => runAction('autoAssign')}>Auto-Assign Owner (Me)</Button>}
        {audit.readinessScore < 100 && <Button appearance="warning" isDisabled={busy} onClick={() => runAction('createBlocker')}>Create QA Blocker Sub-task</Button>}
        <Button appearance="default" isDisabled={busy} onClick={() => runAction('postReport', { reportSummary: `Score: ${audit.readinessScore}/100 (${audit.verdict})` })}>Post Audit Report Comment</Button>
        <Button appearance="subtle" onClick={fetchAudit}>Re-run Audit</Button>
      </Stack>
      {actionMsg && <Text><Strong>{actionMsg}</Strong></Text>}
      {Array.isArray(audit.history) && audit.history.length > 0 && (
        <Stack space="space.050">
          <Text><Strong>Governance & Audit Trail:</Strong></Text>
          {audit.history.map((h, i) => <Text key={i}>• [{h.timestamp}] {h.source} → {h.verdict}</Text>)}
        </Stack>
      )}
    </Stack>
  );
};
ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
