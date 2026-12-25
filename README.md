# WIVEE Family Roots
Public, privacy-minimized static family history archive. No registration, analytics, ads, payment, third-party libraries or private research data.

## Public build
Serve `index.html`, `graph.json`, `app.js`, `tree.js`, `style.css`, `tree.css`, `vercel.json`. All runtime assets are same-origin. For a local preview use any static HTTP server. The JSON deliberately includes role labels only. Family testimony and hypotheses are explicitly marked; neither is documentary proof.

## Updating
Private research data is NOT in this repository. A separate local export applies a node/edge allowlist and an exclusion policy, validates topology and rejects non-allowlisted fields. Export only approved generic public data; verify content and relationships, compare hashes and run tests before committing. Publish only verified public asset changes; no polling or automatic publishing of private research data. The hosting platform builds on the new repository's main branch (when connected). Roll back only to a still-permitted, sanitized commit. Public copies and caches cannot be guaranteed to disappear; omit identifying information by default.
GitHub Pages serves the root of `main` and rebuilds on accepted pushes. Mobile QA uses standard free public-repository runners and preinstalled Chrome. Screenshots are encoded in job logs, no artifact storage reservation.
