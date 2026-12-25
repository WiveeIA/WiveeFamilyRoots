# WIVEE Family Roots
Public, consent-scoped family history archive. Static mobile-first interface. No registration, analytics, ads, payment, third-party libraries or private research data.

## Public build
Serve `index.html`, `graph.json`, `app.js`, `tree.js`, `style.css`, `tree.css`, `vercel.json`. All runtime assets are same-origin. For a local preview use any static HTTP server. The public JSON contains consent-scoped names, minimal family biography/year information, and roles. Family testimony and hypothetical identity are distinctly labeled. Unknown ancestor slots are expandable visual positions, not people or confirmed identities.

## Updating
Private research and consent register are NOT in this repository. A separate local export applies a field, person and relationship allowlist and an exclusion policy, validates topology and rejects non-allowlisted fields. Export only approved public facts; verify content and relationships, compare hashes and run tests before committing. Publish only verified public asset changes; no polling or automatic publishing of private research data. The hosting platform builds on the new repository's main branch. Roll back only to a still-permitted, sanitized commit. Public copies and caches cannot be guaranteed to disappear; omit sensitive information by default. Requests to exclude a person or field are handled through the private archive owner.

GitHub Pages serves the root of `main` and rebuilds on accepted pushes. Mobile QA uses standard free public-repository runners and preinstalled Chrome. Screenshots are encoded in job logs, no artifact storage reservation.
