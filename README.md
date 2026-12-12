🛡️ AegisGate AI

Autonomous DevSecOps Release Command Center, Predictive Blast-Radius Digital Twin & Zero-Trust SHA-256 Release Seal for Jira & Rovo.
Built for Codegeist 2026: Build with context. Ship with confidence.

✨ Key Features

• Predictive Release Digital Twin & Blast-Radius Simulator: Models cascading failure dependencies, blast radius %, recovery MTTR, and generates executable Canary & Rollback runbooks.
• Zero-Trust SHA-256 Cryptographic Release Seal: Mints a tamper-proof SHA-256 hash of project issues and detects post-approval scope drift.
• Enterprise Release Command Center (jira:projectPage): Policy simulator (Standard 75%+, Strict Enterprise 90%+, Emergency Hotfix 60%+), 1-click Batch Auto-Fix, Auto-Owner Assignment, and Auto-Generated Stakeholder Release Notes.
• Autonomous Event Triggers & Issue Context Guard (jira:issueContext): Automatically tags issues (relguard-safe, relguard-caution, relguard-blocked), creates QA Blocker sub-tasks, and logs an immutable Governance Audit Trail.
• Rovo Agent & Atlassian MCP (rovo:agent + rovo:mcp): 10 autonomous Forge actions with zero external egress (Runs on Atlassian eligible).

📂 Source Code Structure

All Forge app source code, UI components (@forge/react), Rovo actions, and manifest.yml are located inside the ./release-readiness-guard directory.

🚀 Installation, Setup & Configuration Instructions (For Judges)


Option 1: Install Directly via Judge Installation Link (Recommended)

1. Open the provided Forge App Installation Link from the Devpost submission page.
2. Select your Rovo-enabled Atlassian Cloud / Jira development site and click Install App.
3. Open any Jira Software project:
	• Click AegisGate AI in the left project sidebar (jira:projectPage) to launch the Enterprise Release Command Center.
	• Open any Jira Issue and select AegisGate AI in the issue context panel (jira:issueContext) to run issue-level risk scans.
4. Open Atlassian Rovo Chat / Agents in your Jira site and invoke the AegisGate AI Agent to run autonomous release checks, blast-radius simulations, or MCP tool actions.

Option 2: Deploy & Run Locally via Atlassian Forge CLI

1. Prerequisites:
	• Install Node.js (v18+) and the Atlassian Forge CLI (npm install -g @forge/cli).
	• Log in to your Atlassian Developer account:bash
forge login
Use code with caution.
	• Provision a free Rovo-enabled Codegeist development site (if not already created):bash
forge site provision
Use code with caution.
2. Clone the Repository & Navigate to the App Folder:bash
git clone https://github.com/shaikhabdul2015-max/codegeist-2026-app.git
cd codegeist-2026-app/release-readiness-guard
Use code with caution.
3. Install Dependencies:bash
npm install
Use code with caution.
4. Register, Deploy & Install the Forge App:bash
forge register
forge deploy
forge install
Use code with caution.
(Follow the CLI prompts to select Jira and enter your Rovo-enabled development site URL).
