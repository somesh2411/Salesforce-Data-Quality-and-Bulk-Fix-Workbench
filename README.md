# Salesforce Data Quality and Bulk Fix Workbench

A portable localhost application for reviewing Salesforce data with an AI semantic evaluator and applying human-approved single-record or bulk changes back to the connected org.

The product is AI-first: it evaluates values with Salesforce field metadata and selected record context. Deterministic checks enforce Salesforce permissions, field types, API limits, and safe update handling. The application must report when AI analysis is unavailable; it must not present rule-only output as semantic review.

Each user connects their own Salesforce org with OAuth and configures an AI provider. The local model is the default privacy path. A hosted model is optional and requires explicit configuration and disclosure. Every Salesforce write requires a before-and-after preview and the user's confirmation.

## Project documents

The Markdown sources are version controlled. The final Word exports are in docs/deliverables_final.

- [Software Requirements Specification](docs/SRS.md)
- [Product Review](docs/PRODUCT_REVIEW.md)
- [Dribbble-Inspired UX Design](docs/UX_DESIGN_DRIBBBLE.md)
- [Technical Architecture and Technology Stack](docs/TECH_STACK_AND_ARCHITECTURE.md)
- [Word document exports](docs/deliverables_final/)

## Portability boundary

A fork contains no org data or credentials. Each adopter configures an OAuth client that their org permits, signs in as a Salesforce user, and receives only that user's accessible records and fields. Salesforce API access and org permissions are required. The code cannot bypass org security or API limits.

## Current project status

The first runnable prototype is implemented. It includes local Salesforce OAuth setup, dynamic object and field discovery, paginated record reads, AI review integration, synthetic demo records, and confirmed single or bulk updates with conflict checks and per-record results. Live Salesforce use still requires your own OAuth client and permissions; semantic review requires a configured local or hosted AI provider.

## Quick start

Requirements: Node.js 22.12 or newer. In PowerShell, run:

    git clone https://github.com/somesh2411/Salesforce-Data-Quality-and-Bulk-Fix-Workbench.git
    cd Salesforce-Data-Quality-and-Bulk-Fix-Workbench
    npm.cmd ci
    npm.cmd run dev

Open http://127.0.0.1:5173 and keep the terminal open. Choose Explore synthetic demo to use sample Account, Contact, and Lead records. Demo changes are in-memory only.

For a production-style local run, use npm.cmd run build and then npm.cmd start. Stop either server with Ctrl+C.

## Connect Salesforce

Configure a Salesforce OAuth client for Authorization Code with PKCE and API access. If Salesforce requires HTTPS for its callback (as External Client Apps do), start the app with `npm.cmd run dev`, then in a second PowerShell window run `cloudflared tunnel --url http://127.0.0.1:4174`. Keep both processes running. Copy the HTTPS tunnel origin printed by cloudflared, append `/api/auth/callback`, and enter that full URL in Connections & settings. Register the same exact URL in the Salesforce OAuth client. The app only accepts requests through that public host at the OAuth callback endpoint; its other APIs remain loopback-only. If the tunnel restarts with a different URL, update it in both places. For OAuth clients that permit loopback HTTP callbacks, the default `http://127.0.0.1:5173/api/auth/callback` can still be used.

In Connections & settings, enter the Consumer Key and Salesforce login URL, save, then choose Authorize Salesforce. Add the Consumer Secret only if the OAuth client requires it. The Consumer Key, login URL, and callback URL are saved in `.local-config.json` on this computer, which Git ignores. The signed-in user's Salesforce permissions still apply. Never share that local file or commit exported org data.

## Enable AI review

Install Ollama and its local service, then run:

    ollama pull qwen2.5:3b

The app reports when no model is ready and does not replace AI with static rules. Findings are AI recommendations for a human reviewer, not factual certification. An optional hosted endpoint can be configured in the ignored .env file; the UI requests consent before sending selected Salesforce values to it.

## Implemented capabilities and limits

- Dynamic discovery of queryable objects and fields visible to the connected Salesforce user, typed filters, paginated reads, and one-hop parent context.
- AI review of selected records and fields, single and bulk editing, before-and-after preview, explicit confirmation, stale-record conflict detection, partial per-row results, and read-back verification.
- Salesforce records and OAuth access tokens are held in memory only and clear on disconnect, expiration, or server restart. The Consumer Key, login URL, and callback URL are stored in the Git-ignored .local-config.json file. An optional Consumer Secret stays in server memory for the current run only; it is not saved to disk or written to logs.
- Synthetic demo offers sample records and edit flow but does not execute AI review or connect to Salesforce.
- One local scan is capped at 10,000 records. Available objects, app navigation, fields, and relationships depend on org metadata and user permissions.

Development UI is on 127.0.0.1:5173 and API on 127.0.0.1:4174. A production-style local server is on 127.0.0.1:5173.

## Regenerate Word documents

The Word exports are generated from the Markdown sources using the script in scripts/build_documents.py. The script requires Python and python-docx.
