# 🛡️ AI Release Readiness & Risk Guard
**Autonomous DevSecOps Release Command Center, Predictive Blast-Radius Digital Twin & Zero-Trust SHA-256 Release Seal for Jira & Rovo.**

## Key Features
- **Predictive Release Digital Twin & Blast-Radius Simulator:** Models cascading failure dependencies, blast radius %, recovery MTTR, and generates executable Canary & Rollback runbooks.
- **Zero-Trust SHA-256 Cryptographic Release Seal:** Mints a tamper-proof SHA-256 hash of project issues and detects post-approval scope drift.
- **Enterprise Release Command Center (`jira:projectPage`):** Policy simulator (`Standard 75%+`, `Strict Enterprise 90%+`, `Emergency Hotfix 60%+`), 1-click Batch Auto-Fix, Auto-Owner Assignment, and Auto-Generated Stakeholder Release Notes.
- **Autonomous Event Triggers & Issue Context Guard (`jira:issueContext`):** Automatically tags issues (`relguard-safe`, `relguard-caution`, `relguard-blocked`), creates QA Blocker sub-tasks, and logs an immutable Governance Audit Trail.
- **Rovo Agent & Atlassian MCP (`rovo:agent` + `rovo:mcp`):** 10 autonomous Forge actions with zero external egress (**Runs on Atlassian** eligible).

## Source Code
All Forge app source code, UI components (`@forge/react`), Rovo actions, and `manifest.yml` are located inside [`./release-readiness-guard`](./release-readiness-guard).
