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
	• Install Node.js (v18+) and the Atlassian Forge CLI: npm install -g @forge/cli
	• Log in to your Atlassian Developer account: forge login
	• Provision a free Rovo-enabled Codegeist development site: forge site provision
2. Clone the Repository & Navigate to the App Folder:
	• git clone https://github.com/shaikhabdul2015-max/codegeist-2026-app.git
	• cd codegeist-2026-app/release-readiness-guard
3. Install Dependencies:
	• npm install
4. Register, Deploy & Install the Forge App:
	• forge register
	• forge deploy
	• forge install
https://developer.atlassian.com/console/install/5f419ca9-ed20-4d8d-8721-463575076aa1?signature=AYABeO0l8AwYCelbvgBwflnmvP8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBstjaxYuIU6xRHcTLuWxsjAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDH0epTeFXZ7y%2FCL99AIBEIA7gfg5gbie1blAx3pGdFwFlg2oEU%2BceCiPuICnAb12pLiaTFm9KD6elJ6SZ6ywOjaqEXdpgvI8n2aaQZ4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHHzU0zvOqdbeHt9a9p%2BggVAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMUDNYXgnuN8SE6BEqAgEQgDuubGfOMDIb3sEe1qdVDa0zIPftnl5XKqju3CrstvzDDOkVpgM5CFc2O%2F5uedpc%2BXEC87qI8qnt0IdHogAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdofgo2uxs796%2FFMo29rKyAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwqnuOnYfe9dxb7244CARCAO2unLccuJ%2FUh%2FtkcOls%2FOLwFxn1p6dbnJdag5TvXMYZ9qlCkX%2BfPaKIPea%2FCyysKwRNKvECA2M5adYRmAgAAAAAMAAAQAAAAAAAAAAAAAAAAAHPJlMyZg55CY0db%2BidvdBH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIptjmgPiHATvK5x8KHaySM7UaTGfMq%2BM4kJ04WG2apB4KoFG5oJGaMdCkFt3K5XPkg%2FJ%2Bdu1w0H%2B14%2FA3n0u5z%2BJA%3D&product=jira
