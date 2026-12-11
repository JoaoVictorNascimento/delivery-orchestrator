# Delivery Orchestrator — Unified Prototype v0.1

M02 visual integration baseline. This package is a local, dependency-free, interactive prototype; it is **not the production application**. All project, provider, pipeline, finding, token and execution data are synthetic. It performs no Git operations, agent calls, authentication or network writes.

## Run locally

Extract the complete ZIP, preserving the directory structure. From the extracted `unified-prototype` directory, run:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open `http://localhost:8080/` in your browser. If port 8080 is in use, use a different port in both the command and the URL. Stop the server with Ctrl+C. Keep the same origin while testing so browser storage is shared. Opening an individual HTML file directly may prevent localStorage sharing between pages.

No npm install, provider account, network access or credentials are needed. Raleway and JetBrains Mono are requested by the CSS; locally unavailable fonts fall back to system fonts. The logo itself uses actual SVG paths from the approved Brand Kit, not installed fonts.

## What is included

- 13 approved views, preserving their individual interactions, under one consistent sidebar and topbar.
- Shared navigation, command palette (Cmd/Ctrl+K), collapsible sidebar, SVG logo and flag selector.
- Persistent EN-US/PT-BR and light/dark/system preferences. The five earliest views use a transitional label dictionary, not complete translation parity; some narrative/evidence strings remain in English. Existing later views retain their bilingual renderers.
- Shared project filters where supported, with explicit deep links for selected demo records.
- Shared synthetic scenario state in `assets/shared.js`; browser localStorage stores decisions, snapshots, publication/verification state and learning status.
- AI Usage area, donut, heatmap, scatter and radar charts, plus the approved Insights views.
- Project and integration settings and simulated diagnostics. No credentials should be entered.
- Captured reference screenshots, syntax and rendering checks, and journey check results.

## Guided demo

1. Start at Overview. Use **Reset scenario** if you have already explored the demonstration.
2. Open DX-028 (Mobile Sync) through the Guided Demo or delivery preview. It is initially awaiting functional validation after local corrections.
3. Choose **Review corrections** to open ACT-018 in Action Center. Confirm all three test scenarios to enable approval, or enter a note and reject.
4. After rejection, return to Deliveries and simulate correction and retest. A new synthetic snapshot invalidates the old decision. Reopen ACT-018 and approve the new snapshot.
5. Return to Deliveries. **Simulate publication** creates a synthetic published SHA, while the verified SHA remains unchanged. Check Pipeline Monitor to inspect the difference.
6. Use **Simulate latest review & CI** to mark the synthetic quality gate passed. The delivery is now Merge ready, not merged. Findings for the current cycle are shown as resolved.
7. Open the new learning candidate ACT-021. Inspect the proposed rule in Knowledge, then approve or reject it in Action Center. The delivery becomes Completed; approved knowledge is scoped to Mobile Sync.
8. Explore AI Usage & Efficiency and Insights. The historical analytics fixtures are illustrative; one focal execution/delivery is connected to the guided demo. They are not a complete event-derived analytics model.

Other scenarios: ACT-019 selects a target branch for DX-031; ACT-020 approves or rejects a proposed duplicate finding for DX-032. DX-033 illustrates a failed pipeline and diagnosis. Only DX-028 has a complete interactive workflow canvas in this version. The other records are linked to their modeled decision/diagnosis screens.

All publication, verification and learning actions are simulated. No automatic merge exists. Approval is bound to the displayed demo snapshot; this is not a security boundary for a production system.

## Structure

```text
unified-prototype/
├── index.html                   # Overview / entry point
├── delivery-details.html
├── action-center.html
├── execution-inspector.html
├── findings.html
├── pipeline-monitor.html
├── knowledge.html
├── ai-usage.html
├── agents.html
├── projects.html
├── integrations.html
├── settings.html
├── insights.html
├── assets/
│   ├── shared.js                # Shared shell, routing helpers, scenario state
│   ├── shared.css               # Transitional brand and shell styles
│   ├── localize.js              # Legacy label localization
│   └── *.svg                    # Brand Kit assets
├── views/                       # Individual screen renderers
├── screenshots/
└── validation/
```

## Implementation and verification limitations

The approved final frontend stack remains React, TypeScript, Vite, shadcn/ui (preset `b1Ha08Wri`), React Router, React Flow, Recharts, i18next/ICU and Zustand. npm registry DNS access was unavailable in the build environment, so this delivery intentionally reuses the approved dependency-free HTML/CSS/JS views rather than pretending to install that stack. The current CSS colors approximate the preset; they are not its official token export. A multi-page shell and shared localStorage store are used instead of a React application or complete normalized data store. The global controls reload the current page; transient page filters or selected tabs may reset.

The local Chromium executable blocked direct HTTP and file navigation (`ERR_BLOCKED_BY_ADMINISTRATOR`). A separate in-memory browser harness loaded the HTML, CSS, JavaScript and logos and supplied a mock localStorage. The harness rendered all 13 views in the four EN/PT × dark/light combinations (52 render checks), checked the route files, and passed 20 interactive/state assertions. See the validation reports. The browser checks did not establish real navigation through localhost, production persistence, complete i18n parity, keyboard/accessibility compliance or responsiveness across devices. No real provider or GitLab capability was tested. The product owner approved Unified Prototype v0.1 and closed M02 for product design and UX. Production frontend implementation and validation remain future work; these prototype checks do not satisfy that gate.

## Future implementation milestones

- Review the integrated experience in a real local browser.
- Extract and verify the exact shadcn preset and migrate the approved shell/views to the actual React stack.
- Replace legacy translation dictionaries with typed i18next namespaces and ensure complete EN-US/PT-BR parity.
- Normalize all synthetic fixtures around shared IDs and derive dashboards from a canonical event model.
- Validate real routes and browser persistence, responsive layouts, accessibility, and the full workflow in Playwright.
- Complete the M02.1 technical feasibility checks before introducing real agent or GitLab operations.

The package is intended as a transitional M02 visual reference; keep it separate from production code until the migration is complete.
