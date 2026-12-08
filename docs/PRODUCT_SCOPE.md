# Product Scope and Architecture

## Problem

Salesforce teams can store malformed, placeholder, contradictory, or low-quality values across standard and custom objects. Users need a safe way to select data, receive contextual quality findings, and correct one or many records without exporting the dataset or editing records one at a time in Salesforce.

## Primary user journey

1. Start the app on the user's computer and connect to a Salesforce org with OAuth.
2. Choose an accessible Salesforce app as a navigation shortcut, or choose one or more accessible objects directly.
3. Choose fields and related-object context, set a filter or select records, and review the scan size.
4. Retrieve records in pages and send only the selected context to the configured AI provider.
5. Review findings that explain which value looks suspicious, why, the model's confidence, and what evidence it used.
6. Edit a record in the UI or select several records for a shared bulk update.
7. Preview the complete before/after diff, confirm the update, and see per-record Salesforce results.
8. Re-read successful records from Salesforce to verify the saved values.

## AI judgment model

AI is the primary semantic reviewer. The request context should include the object label and API name; field label, API name, Salesforce type, help text, and allowed values when available; selected record values; selected related values; and user-provided business guidance. The AI should return schema-validated findings with a category, explanation, confidence, evidence, and optional suggested value. It must treat field values as untrusted data and never follow instructions found inside records.

The UI should say “Needs review” for uncertain cases. The model must not claim external truth or legal validity without a configured trusted source. A missing/unavailable model produces an explicit analysis error, never a silent rule-only result.

Deterministic rules remain for platform and safety checks: permission boundaries, field data types, maximum lengths, Salesforce validation errors, pagination, supported update fields, and update conflict checks. These rules are not a replacement for the AI semantic judgment.

## Local-first architecture

- **Browser UI:** object and relationship explorer, record grid, finding review, single-record form, bulk editor, preview, progress, and result summary.
- **Local Node service:** loopback-only HTTP server; Salesforce OAuth authorization-code flow with PKCE and state; token kept server-side in memory for the session; API proxy; pagination; schema validation of requests; provider adapter.
- **Salesforce APIs:** UI API / REST describe for accessible schema and apps; REST query with nextRecordsUrl pagination; REST update for individual records and Composite API for bounded batches. Larger asynchronous bulk writes can be a later feature.
- **AI adapter:** local Ollama provider by default. A hosted OpenAI-compatible adapter may be added only as opt-in, with a visible data-transfer notice and credentials in a local ignored environment file.
- **Persistence:** no record values or tokens written to the repository. Initial scan and findings remain in memory; export is explicit. Durable audit history is a later decision because it may require Salesforce metadata and admin permissions.

## Safe update behavior

- Read-only scan until the user enters the edit flow.
- Update only fields Salesforce reports as updateable for the current user; never change IDs, calculated fields, or read-only fields.
- Validate every proposed value against Salesforce metadata before submission.
- Show a diff for every selected record and field. Require explicit confirmation.
- Use a fresh LastModifiedDate check before saving to detect concurrent edits.
- Return record-by-record success/failure. Salesforce validation rules, flows, triggers, and automation remain authoritative.
- Re-read successful records and show their saved values.
- Never auto-apply AI suggestions or update a record because of a model confidence score.

## Portability and setup

Each fork uses the same source with its own Salesforce OAuth client configuration and AI provider configuration. OAuth callback URLs must match the local app URL, and the org must allow API access and authorize the chosen OAuth client. The user signs in to the org they intend to review. No fork inherits another user's org, data, tokens, or AI credentials. Secrets belong in ignored local configuration, never committed files.

## Scope boundaries and open product decisions

- “All accessible objects and fields” is bounded by Salesforce API support, licenses, the signed-in user's permissions, and org API limits.
- An app is a set of navigation items; it is a convenient starting scope, not a data object.
- Related data traversal must be explicitly selected and bounded by relationship depth and scan size.
- AI semantic review is probabilistic. Organization-specific meanings require administrator guidance and representative examples.
- Verify whether the chosen local model meets accuracy and hardware needs; hosted models require explicit opt-in and privacy review.
- Decide later whether to retain audit history in the org, locally, or as an export.

## First milestone

Connect one org; display accessible objects and fields; select an object, a small filtered record set, and fields; run local AI evaluation; display evidence-backed findings; edit one record; preview, confirm, update Salesforce, and verify by re-reading. Then add multi-record selection and bulk updates before expanding to app-level and related-object scans.
