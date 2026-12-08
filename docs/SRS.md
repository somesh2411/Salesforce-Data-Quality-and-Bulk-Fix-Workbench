# Salesforce Data Quality and Bulk Fix Workbench Software Requirements Specification

Version 1.1  
Date 18 November 2026  
Status Implemented prototype baseline  
Owner Project team

## 1. Purpose

This SRS defines requirements for a local-first application that connects to a Salesforce org, reviews user-selected records with an AI semantic evaluator, and supports safe single-record and bulk updates from the same interface. It is the implementation baseline for developers, reviewers, and org administrators. AI performs contextual data-quality judgment; deterministic checks enforce platform constraints, permissions, and safe writes.

## 2. Product scope

The Workbench is a desktop-browser application served from the user's computer. The user authorizes a Salesforce org through OAuth. The app discovers objects, fields, apps, and relationships available to that Salesforce user. The user selects an app or object, chooses related context and records, scans data, reviews AI findings, and confirms any proposed changes.

The product is portable source code. Each adopter configures an OAuth client and AI provider for their environment. No fork inherits another org, token, record, or API credential. This implementation discovers queryable objects and fields exposed to the connected user, caps a local scan at 10,000 records, and offers one-hop parent context; access remains bounded by Salesforce permissions, API availability, and local resource limits.

The product does not bypass Salesforce security, certify legal or real-world facts without an authoritative source, or silently change data. It is not a supplier-only application and does not require installation of custom Salesforce objects for its core workflow.

## 3. Users and roles

| Role | Responsibilities |
| --- | --- |
| Salesforce reviewer | Connects an org, selects data, reviews findings, edits records, and confirms updates. |
| Salesforce administrator | Enables API access, configures OAuth, grants permissions, and supplies policy guidance where needed. |
| Local app operator | Configures the AI provider and runs the app on the local machine. A reviewer may also be the operator. |

The app acts as the connected Salesforce user. A separate administrator role inside the application is not required for the initial release.

## 4. Terms

| Term | Meaning |
| --- | --- |
| Scope | The selected app, object, related objects, filters, fields, and record set for a scan. |
| Semantic review | AI assessment of whether a value appears meaningful and consistent with field and record context. |
| Finding | A review item with affected record and field, explanation, evidence, confidence estimate, and optional suggested value. |
| Proposed change | A value prepared for a human to inspect and approve before Salesforce update. |
| Local model | An AI model served on the user's machine, such as through Ollama. |
| Hosted model | An AI service reached over the network. Selected data leaves the local machine when sent to this provider. |

## 5. Assumptions and constraints

1. The target org has Salesforce API access enabled and the user can authorize an OAuth client.
2. OAuth configuration is performed for each org or through an app registration installed and approved by that org.
3. Salesforce object, field, record-sharing, and edit permissions remain authoritative.
4. All-record scans use paginated API queries, bounded batches, and Salesforce rate limits. The UI must not load a whole org into one browser response.
5. AI is probabilistic. Field metadata, help text, related values, and administrator-provided guidance improve relevance; they cannot prove a value is true.
6. A local model is the default privacy mode. Hosted AI is optional, requires explicit configuration, and must disclose the outbound data scope.
7. The first release does not automatically execute an AI recommendation. A person confirms every update.
8. External identity, registry, address, phone, and tax verification require a separately configured trusted data source.

## 6. User workflows

### 6.1 Connect and prepare

The user starts the local app, selects Connect Salesforce, completes the Salesforce sign-in and consent flow, and returns to a page showing the authorized org identity. The user selects an available AI model and sees whether it is ready. Disconnect ends the local session and clears in-memory tokens.

### 6.2 Select and scan data

The user chooses a Salesforce app as a navigation shortcut or selects an object directly. The user can add related objects within a visible, bounded relationship depth. The user chooses queryable fields, filters records through a safe filter builder, or selects a broader scan. The app shows the estimated scope and lets the user select multiple records. Retrieval proceeds in pages with progress, cancellation, and clear API-limit errors.

### 6.3 Review AI findings

The reviewer chooses the fields and context to analyze. The AI receives schema context and only the selected record values needed for that scan. It returns structured findings. The UI identifies suspicious values as review suggestions, explains evidence, and shows an estimated confidence. If the model is unavailable, the app reports that analysis did not run; it does not replace semantic analysis with simple rules.

### 6.4 Correct records

A reviewer can edit one record or select many records and apply shared field values or per-record changes. AI-suggested values are optional starting points. The app validates that fields are editable, checks the record has not changed since review, and displays the full before-and-after diff. The user confirms the update. Salesforce validation rules, flows, triggers, and other automation run normally. The UI reports results by record and re-reads successful records to verify saved values.

## 7. Functional requirements

| ID | Requirement | Priority | Acceptance condition |
| --- | --- | --- | --- |
| FR-001 | Serve the application on loopback by default. | Must | The app binds to 127.0.0.1 and does not expose a public listener by default. |
| FR-002 | Connect each org using OAuth authorization code with PKCE and state validation. | Must | The user authorizes and identifies the org without entering a Salesforce password into the app. |
| FR-003 | Keep tokens server-side and support disconnect. | Must | Browser scripts cannot read tokens; disconnect removes the local session token. |
| FR-004 | Discover available Salesforce objects. | Must | The object picker includes only objects returned as accessible and queryable to the connected user. |
| FR-005 | Support app-based scope selection. | Should | The app lists accessible Salesforce apps and their navigation objects; direct object selection remains available. |
| FR-006 | Discover field labels, API names, types, help text, picklist options, relationships, and editability. | Must | The field picker uses Salesforce describe data and marks non-editable fields. |
| FR-007 | Select related objects and context with a visible depth limit. | Should | The reviewer can inspect and choose relationships; the UI shows which related data will be queried. |
| FR-008 | Filter and select records without requiring raw SOQL. | Must | The reviewer can build supported filters and select individual or multiple records. |
| FR-009 | Retrieve the complete selected scope through pagination. | Must | The UI shows progress and count, supports cancellation, and respects Salesforce query and API limits. |
| FR-010 | Choose which fields and related values are sent for AI analysis. | Must | The request uses only selected review context and displays that context before hosted analysis. |
| FR-011 | Use an AI model as the primary semantic reviewer. | Must | Findings come from a configured model using field metadata and record context. |
| FR-012 | Provide local AI by default and optional hosted providers. | Must | Local mode makes no model call outside the machine; hosted mode requires explicit selection and notice. |
| FR-013 | Return structured, field-level findings. | Must | Each finding references a returned record and field and includes category, rationale, evidence, confidence estimate, and optional suggestion. |
| FR-014 | Treat Salesforce values as untrusted content. | Must | Values cannot change system instructions, trigger tools, or be interpreted as commands or query fragments. |
| FR-015 | Report model absence or failure clearly. | Must | No rule-only result is presented as an AI review when the model is unavailable. |
| FR-016 | Support a single-record edit in the UI. | Must | A reviewer can edit supported fields and see Salesforce type and permission constraints. |
| FR-017 | Support multi-record selection and bulk updates. | Must | A reviewer can apply shared values or distinct field changes to selected records. |
| FR-018 | Allow a reviewer to accept, change, or discard an AI suggestion. | Must | Suggestions never write to Salesforce without review and confirmation. |
| FR-019 | Show a complete before-and-after preview. | Must | The preview identifies every record and field that will change before confirmation. |
| FR-020 | Limit writes to fields Salesforce reports as updateable. | Must | Read-only, calculated, inaccessible, or unsupported fields cannot be submitted. |
| FR-021 | Detect concurrent edits before writing. | Should | A changed record is flagged; the reviewer must refresh or rebase the proposed edit. |
| FR-022 | Apply single and bounded bulk updates through Salesforce APIs. | Must | Updates execute as the connected user and respect org automation and validation. |
| FR-023 | Report partial bulk results per record. | Must | Success, conflict, and Salesforce error are displayed for each selected record. |
| FR-024 | Re-read successful records after update. | Must | The result view shows values returned from Salesforce after the write. |
| FR-025 | Keep an in-session update history and support export. | Should | A reviewer can inspect the session changes and explicitly export a report. |
| FR-026 | Accept administrator guidance for object and field meaning. | Should | Guidance is associated with schema context and included in AI requests when enabled. |
| FR-027 | Provide synthetic demo mode. | Should | New users can explore without connecting or uploading real data. |
| FR-028 | Support fork-specific configuration. | Must | No secrets, org IDs, or personal tokens are committed; setup instructions describe OAuth and AI configuration. |

## 8. AI review contract

The evaluator should distinguish likely placeholder content, incomplete fragments, malformed values, contradictions with selected context, possible duplicate values, and cases where context is insufficient. It returns structured results rather than unbounded prose.

Each finding includes the affected record and field, the value or evidence that caused concern, a plain-language explanation, an estimated confidence band, and an optional suggested correction. It states when it needs more context. The UI labels AI results as recommendations for review, not verified truth.

The evaluator should use field label, API name, type, help text, picklist values, object label, record type when available, selected sibling fields, selected related fields, and administrator guidance. It must not infer external facts absent from the provided context.

## 9. Update and audit requirements

Writes are made through Salesforce APIs as the connected user. Single and bounded multi-record updates use the Salesforce Composite sObject collection endpoint with per-record results. Larger asynchronous bulk operations may be added after the first release.

The UI captures proposed value, original value, record identifier, field, local timestamp, and Salesforce outcome for the active session. The application does not persist full records or tokens by default. Durable audit retention is an org policy decision and may require a separately authorized Salesforce object or local encrypted storage.

## 10. Non-functional requirements

| ID | Area | Requirement |
| --- | --- | --- |
| NFR-001 | Security | Apply Salesforce sharing, CRUD, and field-level access; do not bypass them. |
| NFR-002 | Security | Protect local routes with same-origin and CSRF controls, safe cookies, input validation, and restrictive content security policy. |
| NFR-003 | Privacy | Keep record data and tokens out of application logs, Git, and analytics. |
| NFR-004 | Privacy | Default to local AI; show an explicit data-transfer notice before hosted analysis. |
| NFR-005 | Integrity | Require human confirmation before every write and verify successful updates. |
| NFR-006 | Scale | Paginate Salesforce reads and bound AI and write batches; display progress and API-limit failures. |
| NFR-007 | Availability | A failed model or Salesforce request must not corrupt the review or silently produce a pass result. |
| NFR-008 | Usability | Use clear labels for scope, analyzed data, findings, conflicts, and write outcomes. |
| NFR-009 | Accessibility | Target WCAG 2.2 AA, including keyboard operation, focus order, contrast, and accessible status announcements. |
| NFR-010 | Portability | Run on supported Windows, macOS, and Linux environments with documented setup and per-org OAuth configuration. |
| NFR-011 | Compatibility | Support Salesforce API versions through configuration and the org's API entitlements. |
| NFR-012 | Maintainability | Separate UI, Salesforce connector, AI provider, review contracts, and update orchestration. |

## 11. Data handling and security

The local server owns OAuth access tokens. The browser receives a session cookie and application session, never the Salesforce bearer token. Data sent to a hosted model must be selected by the reviewer and disclosed before analysis. Logs omit record values, tokens, and model prompts. AI output is parsed against a schema, treated as untrusted, and escaped before display.

OAuth secrets, AI keys, and personal Salesforce configuration are stored in ignored local configuration. Example files contain placeholders only. The app does not include a shared production secret in the repository.

## 12. Error handling

The UI distinguishes authentication expiry, insufficient Salesforce permission, inaccessible fields, unsupported objects, query/API limits, unavailable AI, malformed model output, record conflicts, Salesforce validation errors, partial bulk failures, and verification mismatch. Each error includes a next action and preserves unsaved edits where safe.

## 13. Out of scope for the first release

- Automatic updates without a person reviewing each proposed change.
- Bypassing Salesforce sharing, field-level security, validation, or automation.
- Verification against government, banking, identity, tax, or address registries.
- Document OCR or file-content review.
- Automatic traversal of every relationship in an org.
- A hosted multi-tenant SaaS service.
- Required Agentforce licensing or an MCP server. These may be evaluated as later integrations.

## 14. Acceptance criteria

1. A clean fork can be configured without committing secrets.
2. A user can connect to a sandbox or Developer Edition org through OAuth.
3. Object and field pickers reflect the connected user's accessible metadata.
4. A reviewer can select an object, fields, filter, and several records.
5. The app retrieves a large selection in pages and shows progress.
6. With local AI configured, selected values receive contextual semantic review.
7. A short fragment in a name or address can be flagged for review with a reason, without asserting universal invalidity.
8. If AI is unavailable, the UI clearly reports that no semantic analysis ran.
9. A reviewer can edit one record and a group of records from the UI.
10. The app shows a complete diff and requires confirmation before Salesforce writes.
11. Read-only or unauthorized fields cannot be written.
12. Salesforce validation errors and partial success are shown per record.
13. Concurrently modified records are detected before overwrite.
14. Successful updates are re-read and shown from Salesforce.
15. No record data, Salesforce token, or AI credential is written to Git or application logs.

## 15. Open decisions before production

- OAuth registration pattern and admin installation instructions for target orgs.
- Minimum local hardware and model size for acceptable semantic review.
- Hosted AI providers and data-processing terms, if any.
- Default record batch size, cancellation behavior, and maximum session memory.
- Whether durable audit history should be written to Salesforce or kept as explicit local export.
- Organization policy format and ownership for field-specific guidance.
- Whether optional Agentforce or MCP integration is included in a later release.
