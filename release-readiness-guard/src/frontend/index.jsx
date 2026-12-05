import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Text, Strong, Badge, Button, Stack, Box, SectionMessage, Spinner } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fixing, setFixing] = useState(false);
  const [posting, setPosting] = useState(false);
  const [actionMsg, setActionMsg] = useState('');

  const fetchAudit = async () => {
    setLoading(true);
    setActionMsg('');
    const res = await invoke('runAudit');
    setAudit(res);
    setLoading(false);
  };

  useEffect(() => {
    fetchAudit();
  }, []);

  const handleAutoFix = async () => {
    setFixing(true);
    setActionMsg('');
    const res = await invoke('autoFix');
    setFixing(false);
    if (res.success && res.updatedAudit) {
      setAudit(res.updatedAudit);
      setActionMsg(`✨ ${res.message}`);
    } else {
      setActionMsg(`❌ ${res.error || 'Auto-fix failed'}`);
    }
  };

  const handlePostReport = async () => {
    if (!audit) return;
    setPosting(true);
    const summaryText = `Readiness Score: ${audit.readinessScore}/100 (${audit.verdict}) | Findings: ${audit.findings.length > 0 ? audit.findings.join(' ; ') : 'All checks passed!'}`;
    const res = await invoke('postReport', { reportSummary: summaryText });
    setPosting(false);
    setActionMsg(res.success ? '✅ Audit report posted to comments!' : `❌ ${res.error}`);
  };

  if (loading) {
    return (
      <Stack space="space.100">
        <Spinner size="medium" />
        <Text>Running AI Release Readiness & Risk Audit...</Text>
      </Stack>
    );
  }

  if (!audit || audit.error) {
    return <SectionMessage appearance="error"><Text>{audit?.error || 'Unable to audit issue.'}</Text></SectionMessage>;
  }

  const badgeAppearance = audit.readinessScore >= 75 ? 'added' : audit.readinessScore >= 50 ? 'moved' : 'removed';

  return (
    <Stack space="space.150">
      <Box>
        <Text><Strong>Readiness Score: {audit.readinessScore}/100</Strong> <Badge appearance={badgeAppearance}>{audit.verdict}</Badge></Text>
      </Box>
      {audit.findings.length > 0 ? (
        <SectionMessage appearance={audit.readinessScore < 50 ? 'error' : 'warning'} title="Detected Release Risks">
          <Stack space="space.050">
            {audit.findings.map((item, idx) => (
              <Text key={idx}>• {item}</Text>
            ))}
          </Stack>
        </SectionMessage>
      ) : (
        <SectionMessage appearance="confirmation" title="All Release Checks Passed">
          <Text>This issue meets all production readiness & governance criteria.</Text>
        </SectionMessage>
      )}
      {audit.passedChecks.length > 0 && (
        <Stack space="space.050">
          <Text><Strong>Passed Checks:</Strong></Text>
          {audit.passedChecks.map((chk, i) => (
            <Text key={i}>✔ {chk}</Text>
          ))}
        </Stack>
      )}
      <Stack space="space.100">
        {audit.readinessScore < 100 && (
          <Button appearance="primary" isDisabled={fixing} onClick={handleAutoFix}>
            {fixing ? 'Auto-Generating Criteria...' : '✨ 1-Click AI Auto-Fix (Add Criteria & Plan)'}
          </Button>
        )}
        <Button appearance={audit.readinessScore === 100 ? 'primary' : 'default'} isDisabled={posting} onClick={handlePostReport}>
          {posting ? 'Posting Report...' : 'Post Official Audit Report Comment'}
        </Button>
        <Button appearance="subtle" onClick={fetchAudit}>Re-run Audit</Button>
      </Stack>
      {actionMsg && <Text><Strong>{actionMsg}</Strong></Text>}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
