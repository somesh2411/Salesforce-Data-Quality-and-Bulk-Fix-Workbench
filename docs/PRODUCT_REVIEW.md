# Product Review for Salesforce Data Quality and Bulk Fix Workbench

Version 1.0  
Date 18 November 2026  
Status Product proposal

## Executive summary

The Workbench is a local application for reviewing and correcting low-quality Salesforce data. It connects to the user's org, lets the user select accessible objects and records, uses AI to assess values in context, and applies only changes a person reviews and confirms.

This product addresses a repeated operational problem: teams can store placeholder, incomplete, malformed, or contradictory values across many Salesforce objects, while standard Salesforce screens make broad review slow. The proposed solution pairs AI-assisted judgment with a controlled update path. It uses the signed-in user's Salesforce permissions and supports a local AI model by default.

## Product problem

A Salesforce org may contain standard and custom objects created by different teams. Generic field-level rules catch empty values and obvious type errors, but they do not reliably judge whether text has meaning in a particular field or conflicts with nearby data. Manual review requires opening records one at a time, and bulk edits can introduce errors if the reviewer cannot preview the impact.

The initial supplier-intake prototype exposed this gap. It could check empty fields and document titles in one custom object, but it could not assess values such as a two-letter contact name, connect its localhost demo to an org, or review records across objects. The Workbench replaces that narrow scope with a reusable Salesforce data-quality workflow.

## Target users

- Salesforce administrators responsible for data quality and org configuration.
- Operations teams that maintain account, contact, lead, case, supplier, and custom-object records.
- Analysts and data stewards who need to review and correct records without exporting a full dataset.
- Salesforce developers who need a forkable reference implementation for OAuth, API metadata discovery, AI review, and safe writes.

## Product value

The reviewer chooses where the tool looks, sees why the AI flagged a value, decides whether the concern is valid, and corrects selected records without leaving the local interface. Product value depends on useful findings, transparent uncertainty, and a dependable Salesforce write path.

The application is portable source code rather than an org-specific package. Each adopter connects their own org and AI provider configuration. This keeps a fork independent while preserving the org's sharing, field permissions, validation rules, flows, triggers, and other automation.

## Core capabilities

1. Connect to a Salesforce org through OAuth.
2. Discover accessible apps, objects, fields, and relationships.
3. Select a bounded data scope and retrieve records in pages.
4. Send selected contextual data to an AI evaluator.
5. Review evidence-backed findings, explanations, confidence estimates, and proposed corrections.
6. Edit one record or a selected group of records.
7. Preview every changed field and confirm writes.
8. Display per-record outcomes and verify successful values from Salesforce.

## Product principles

- AI judges meaning in context; deterministic checks handle system constraints and safe writes.
- A finding asks for review. It is not proof that a value is false.
- The reviewer controls scope, AI data sharing, and every Salesforce write.
- The local model is the default privacy path. A hosted provider requires explicit configuration and disclosure.
- The app uses the current user's Salesforce permissions and reports inaccessible data clearly.
- An AI suggestion never changes Salesforce on its own.

## Example user experience

A reviewer selects Contacts and asks the AI to assess Name, Mailing Address, and Email for 250 filtered records. The AI sees field labels, field types, help text, and selected neighboring values. It flags a Name value of "se" as a likely fragment and explains that the value appears too short to be a meaningful person's name. It flags an Address value of "we" as a possible placeholder and states that the model cannot verify whether an address exists.

The reviewer opens the affected records, corrects the values or marks the findings as acceptable, selects the applicable records, previews all changes, and confirms. Salesforce processes each update through existing automation. The app lists successful updates, conflicts, and rejected rows separately.

## Product risks and controls

| Risk | Product response |
| --- | --- |
| AI false positives | Show evidence and confidence estimate; allow dismiss, accept, or edit; measure reviewer outcomes. |
| AI misses incorrect data | State the selected review context; allow administrators to add field guidance and trusted data sources. |
| Sensitive values leave the device | Default to local inference; let the reviewer choose fields; require visible consent for hosted AI. |
| Bulk update affects unintended records | Show scope, record count, before-and-after diff, and explicit confirmation. |
| Concurrent edit is overwritten | Compare modification version before update and ask the reviewer to refresh on conflict. |
| Salesforce automation rejects or changes data | Display Salesforce's per-record response and re-read the saved record. |
| A fork cannot connect automatically | Document per-org OAuth registration, API entitlement, and administrator consent. |

## Success measures

The first pilot should establish a baseline before setting numerical targets. Useful measures include:

- Percentage of AI findings that reviewers confirm as useful.
- False-positive and dismissed-finding rates by field type and object.
- Percentage of scans completed without an API or model error.
- Time from scan start to review completion.
- Update success rate and common Salesforce rejection reasons.
- Percentage of AI suggestions accepted, edited, or rejected.
- Number of records reviewed per session and amount of data sent to each AI provider.

These measures should use opt-in feedback or anonymized counters. The app should not collect record values for product analytics.

## Recommended release plan

### Phase 1

Build the local interface, OAuth connection, object and field discovery, filtered paginated reads, local model integration, and findings review.

### Phase 2

Add single-record editing, bulk selection, previews, conflict detection, Salesforce updates, per-record outcomes, and post-write verification.

### Phase 3

Add app navigation presets, related-object context, configurable field guidance, scan profiles, richer local history, export, and optional hosted model adapters.

### Later evaluation

Assess Agentforce and MCP integrations only after the local AI and Salesforce update workflow has been proven. Their availability and licensing differ across orgs, so they should not be required for the portable core.

## Product decision

Proceed with an AI-first, local-first Salesforce data-quality client. Keep the first release safe by requiring a person to inspect every proposed write. Measure AI relevance and Salesforce update reliability with a sandbox pilot before using production data.
