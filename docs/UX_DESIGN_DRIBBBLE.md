# User Experience Design for Salesforce Data Quality and Bulk Fix Workbench

Version 1.0  
Date 18 November 2026  
Status Design baseline

## Design goal

Create a clear Salesforce data-quality workspace that makes three things obvious at every step: what data is in scope, why the AI raised a concern, and exactly what will change in Salesforce. The visual direction is Dribbble-inspired in polish and craft, while the interaction model remains practical for an operations team handling real records.

This is an original design brief, not a recreation of a specific Dribbble design. It uses a calm, information-dense workspace with visible data provenance, restrained color, and prominent review controls.

## Experience principles

1. Keep the connected org and scan scope visible.
2. Make review findings understandable without reading raw model output.
3. Treat AI confidence as a guide and show uncertainty in plain language.
4. Separate analysis from editing and separate preview from commit.
5. Keep privacy and outbound AI provider status visible.
6. Make large scans manageable with progress, filters, and cancellation.

## Navigation and page layout

The app has a left navigation rail with Review workspace, Scan history, and Settings. A slim top bar shows the product name, connected org, current environment, model status, and disconnect control. The central area changes by task. The right side may show contextual help or a scan summary, but it must not squeeze the data grid.

### Main workspace

| Region | Content |
| --- | --- |
| Left rail | Product mark, Workspace, History, Settings, connection indicator. |
| Top bar | Org name and environment, model name and locality, user session, disconnect. |
| Scope row | Selected Salesforce app/object, related objects, filters, fields, record count. |
| Main canvas | Record grid, findings list, or edit preview based on workflow stage. |
| Bottom action area | Scan, review selected findings, edit, preview changes, confirm updates. |

## Visual direction

Use a light neutral canvas with deep navy text, Salesforce blue for primary actions, and controlled amber, red, and green status colors. Reserve red for high-risk findings or failed updates. Use amber for needs review. Use teal or green for verified save success. Do not use color alone to communicate state.

| Token | Recommended value | Use |
| --- | --- | --- |
| Canvas | #F4F7FA | Main page background. |
| Surface | #FFFFFF | Panels, tables, forms. |
| Primary text | #152B3C | Headings and body text. |
| Secondary text | #65788B | Labels and supporting details. |
| Brand blue | #0B6FC2 | Primary actions and selected navigation. |
| Review amber | #B56B00 | Needs-review state and confidence prompts. |
| Error red | #B42318 | Salesforce failure and severe concern. |
| Success green | #16845B | Confirmed save and verified outcome. |
| Border | #D7E0E8 | Table and card boundaries. |

Use a clean sans-serif such as Inter or Segoe UI. Use a consistent 4 or 8 pixel spacing scale, 8 to 12 pixel corner radius, clear focus rings, and restrained shadows. Keep body text readable at 14 to 16 pixels and avoid small labels below 12 pixels.

## Screen designs

### 1. Connect Salesforce

Show a short explanation of the local connection, a Connect Salesforce button, and a separate model status panel. Do not request a password in the app. Salesforce handles authentication in its own sign-in page. After callback, show org name, environment type if known, and the authenticated user.

States include not configured, connecting, connected, consent denied, invalid OAuth setup, and disconnected. Error messages should identify the next admin step, such as enabling the OAuth client or API access.

### 2. Select data scope

Use a two-column layout. The left side selects an app or object; the center lists objects, fields, and relationships available to the user. A scope summary shows objects, selected fields, filters, record count, estimated pages, and AI provider. Related-object selection is explicit and displays the relationship path.

Avoid raw SOQL as the default. Offer structured filters for common field types. If an advanced query mode is later added, validate it server-side and show the exact query scope before execution.

### 3. Review records

Use a table with sticky column headers and a fixed selection column. Support search, filter chips, sorting, pagination, and selecting individual or visible records. Show record count and fetched count separately. Keep long text truncated with an accessible expansion control.

The Scan with AI action states exactly which fields and related values will be analyzed. When the provider is hosted, show a data-transfer confirmation before the first request and a persistent hosted indicator during analysis.

### 4. Findings workspace

Use a list or split view. The left pane contains records and finding counts; the right pane shows the selected record, affected fields, AI explanation, evidence, confidence estimate, and proposed value. Provide Review, Accept suggestion, Edit value, Dismiss, and Needs more context actions.

Do not use a green check to imply factual verification. Use labels such as Likely okay, Needs review, and Insufficient context, with explanatory text.

### 5. Edit and preview changes

The edit form displays field label, current value, proposed value, Salesforce type, and editability. The bulk editor supports shared-value changes and per-record edits. Before commit, show a review table with record, field, old value, new value, and reason. Conflicts or non-editable fields are blocked before confirmation.

The confirmation action names the number of records and fields being changed. The completion state lists Saved, Failed, and Needs refresh groups. A successful update includes a post-write value read from Salesforce.

### 6. Settings and scan history

Settings include OAuth setup status, model provider, model name, privacy mode, and optional field guidance. Scan history contains session summaries and counts; it does not persist record values by default. Export is a deliberate user action and clearly identifies included columns.

## Interaction states

| State | Visual and behavior |
| --- | --- |
| Loading | Skeleton rows, progress label, cancel control, no false zero state. |
| Empty | Explain whether no records match, no fields were selected, or the connected user lacks access. |
| AI unavailable | Display a model connection error and offer retry or settings; do not show a clean result. |
| Needs review | Amber label, rationale and evidence, available reviewer actions. |
| Low confidence | State that context is insufficient and avoid suggesting an exact replacement. |
| Salesforce conflict | Show current and reviewed timestamps, block overwrite, provide refresh action. |
| Partial bulk failure | Separate successful and failed records; include per-record Salesforce error. |
| Save verified | Show Salesforce-returned values and completion time. |

## Accessibility and responsive behavior

Target WCAG 2.2 AA. All controls must work by keyboard, selections need visible focus, table headers need accessible names, and status changes must be announced to screen readers. Do not communicate findings by color alone. Maintain readable contrast and support browser zoom to 200 percent.

At tablet widths, collapse the left rail and keep scope controls accessible. At narrow widths, switch the record table to a record list and show findings in a single-column detail panel. Bulk preview may scroll horizontally, but essential record, field, and result information must remain available without horizontal scrolling where feasible.

## Dribbble presentation board

A product showcase can use five original frames: connected-org dashboard, scope builder, AI findings split view, bulk-change preview, and verified update results. Use identical realistic sample data across frames. Label AI output as a review suggestion and show the Salesforce org badge so the integration is clear. Avoid decorative AI gradients, invented metrics, or success claims the implementation cannot support.

## Design acceptance checklist

- The user always sees the connected org and AI provider.
- The user can tell which fields and records are being analyzed.
- Each finding explains its evidence and uncertainty.
- Hosted data transfer is visible and opt-in.
- Every Salesforce update has a before-and-after preview.
- Bulk outcomes are distinguishable per record.
- Keyboard, screen-reader, contrast, and zoom behavior are considered.
