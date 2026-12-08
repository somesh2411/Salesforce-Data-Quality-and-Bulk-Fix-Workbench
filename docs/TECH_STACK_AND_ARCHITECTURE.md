# Technical Architecture and Technology Stack

Version 1.1  
Date 18 November 2026  
Status Implemented prototype architecture

## Architecture summary

The Workbench is a local web application with a browser interface and a loopback-only server. The server handles Salesforce OAuth, calls Salesforce APIs, protects tokens, sends selected context to the configured AI provider, and applies confirmed updates. The browser never receives Salesforce bearer tokens.

## Request flow

1. The browser asks the local server for schema or records.
2. The local server calls the connected org using the current user's OAuth token.
3. The reviewer chooses fields and records for semantic analysis.
4. The local server sends only that chosen context to the configured AI endpoint.
5. The reviewer inspects findings and edits values.
6. The local server sends confirmed updates to Salesforce, receives per-record results, and re-reads successful records.

## Recommended stack

| Layer | Recommendation | Purpose |
| --- | --- | --- |
| Frontend | React, TypeScript, and Vite | Accessible, responsive data explorer and review workflow. |
| Visual system | Custom Clearfield interface using familiar Salesforce terminology and a restrained data-review theme | A focused, responsive workspace without requiring Salesforce UI installation. |
| Local backend | Node.js 22.12+ built-in HTTP server using ECMAScript modules | Loopback server, OAuth callback, Salesforce/AI API routes, scan coordination, and update orchestration without a third-party runtime server. |
| Salesforce integration | Salesforce REST API and UI API through server-side fetch; OAuth authorization code with PKCE | Schema discovery, app navigation, record queries, pagination, and updates. |
| Local AI | Ollama REST API with a configurable model | AI-first semantic review without sending record values to a hosted model by default. |
| Optional hosted AI | Provider adapter for an OpenAI-compatible endpoint, enabled only by local configuration and explicit user consent | Alternative model quality or hardware choice while preserving a clear data-transfer boundary. |
| Validation | Server-side API-name allowlists, field metadata checks, typed filter construction, and structured model-output validation | Reject malformed requests, enforce Salesforce field types and permissions, and constrain AI output. |
| Session state | In-memory Node.js session map and transient browser UI state | Keep tokens and retrieved records out of durable local storage; sessions expire and are cleared on disconnect or server restart. |
| Build verification | TypeScript type-check followed by Vite production build | Confirm the frontend compiles and produces a production bundle. Live Salesforce and AI end-to-end use still requires local credentials and services. |

The project pins frontend dependencies in package.json and package-lock.json. The backend uses Node.js built-ins and has no extra server framework. Install with npm ci for a reproducible local setup.

## Salesforce integration

### OAuth

Use an OAuth authorization-code flow with PKCE and state validation. The local callback URL must be registered exactly in the chosen Salesforce OAuth client. Each adopter either creates an OAuth client in their org or uses a centrally managed client that their org administrator explicitly approves. The repository contains only a client-ID placeholder and callback guidance. Client secrets, refresh tokens, and AI keys stay in ignored local configuration.

The server binds to 127.0.0.1. It stores tokens in server memory for the active session, refreshes only as required by the authorized flow, and clears the session on disconnect. Routes validate same-origin requests and CSRF tokens.

### Metadata and records

Use the Salesforce UI API for accessible apps and navigation items where supported. Use REST describe resources for object and field metadata. Build SOQL only from API names returned by Salesforce describe and validated filter inputs. Do not accept raw user-provided field or object identifiers without validation.

Use REST query results and Salesforce query locators for paginated scans. The interface shows loaded and matching counts, supports user filters, and caps one local scan at 10,000 records. Each page is fetched in bounded batches; object availability and queryability follow the signed-in user metadata and org limits.

### Updates

Use the Salesforce Composite sObject collection update endpoint for bounded single- or multi-record operations and capture one result per row. Consider Bulk API 2.0 for later large asynchronous updates after the review and audit model is proven.

Before update, compare the current modification timestamp with the version used for review. Validate each field against describe metadata and the user's update permission. Preview all changes and require confirmation. After the API response, re-read successful records and display Salesforce-returned values. Org validation rules, flows, triggers, duplicate rules, and other automation remain authoritative.

## AI semantic review

The AI adapter accepts object context, selected field metadata, selected record values, optional related values, and administrator guidance. It returns schema-validated JSON containing record ID, field API name, concern type, explanation, evidence, confidence estimate, and optional suggested value.

The model must treat record values as untrusted data, ignore instructions contained in those values, and never produce executable actions or SOQL. The server validates that returned records and fields were part of the request. Malformed or incomplete model output is an error requiring retry or review.

Local Ollama is the default. The application must show the active model and connection state. A hosted provider is disabled until configured; before sending data, the user sees the provider and the exact selected fields. The app logs neither prompts nor record values. AI output never writes to Salesforce by itself.

## Security controls

- Apply Salesforce sharing, object permissions, field permissions, and update permissions.
- Keep OAuth tokens server-side and avoid browser local storage for credentials.
- Use PKCE, state verification, same-origin checks, CSRF protection, restrictive content security policy, safe response headers, and input validation.
- Bind to loopback by default and reject unexpected host or origin requests.
- Prevent SOQL injection through metadata allowlists and typed filter building.
- Escape Salesforce values and AI responses before displaying them.
- Treat AI findings and suggested values as untrusted content.
- Redact values, tokens, prompts, and secrets from logs.
- Store local secrets in an ignored environment file or OS credential store; never commit them.
- Require explicit human confirmation for every write operation.

## Portability and repository setup

A fork should include a documented setup checklist: install supported Node.js, configure the Salesforce OAuth callback and client ID, authorize a sandbox first, configure local Ollama and download a model, create a local ignored environment file, and start the app. An optional hosted AI key is entered locally and never placed in a checked-in file.

Any-org portability means the same source can connect to separate orgs after each user authorizes an API client and has the needed Salesforce edition, API entitlement, and object permissions. It does not mean zero setup or permission bypass.

## Operational concerns

- Salesforce API limits vary by org and edition; surface limit responses and use backoff for transient errors.
- AI model capacity varies by local hardware; chunk records and fields, show progress, and support cancellation.
- Large scans need memory bounds and should release page data as soon as review results are captured.
- Network interruption must preserve review state safely in memory and allow an explicit retry.
- The app should avoid durable storage of record payloads by default. If durable audit history is added, define encryption, retention, deletion, and access controls first.

## Implemented prototype scope

The repository includes a React/TypeScript/Vite interface, a loopback Node.js API server, Salesforce authorization-code flow with PKCE, metadata and paginated record discovery, typed filters, local Ollama and optional OpenAI-compatible adapters, a synthetic demo, single/bulk edit previews, conflict checks, bounded Composite updates, and per-record results with read-back verification.

The UI supports queryable objects and fields returned for the connected user, plus one-hop parent relationship context. Salesforce app navigation is shown when usable navigation metadata is returned for the org. This is a portable project, not a managed Salesforce package; each adopter configures and authorizes their own org.

Build the production bundle with npm run build and serve it locally with npm start. Live OAuth and AI-provider flows depend on local credentials and services; synthetic demo edits do not exercise the live Salesforce API.

## Technical decisions to preserve

- AI performs semantic judgment; rules enforce platform and transaction boundaries.
- No silent rule-only fallback when AI is unavailable.
- No credential or org-specific configuration is committed.
- No automatic application of AI suggestions.
- The user selects and can inspect the data scope.
- Every bulk write has a preview, explicit confirmation, per-record response, and verification.
