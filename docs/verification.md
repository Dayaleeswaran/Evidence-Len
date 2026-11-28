# Build verification — 28 November 2026

Observed on Windows, Node.js 22.22.2. These results apply to the initial local implementation, not general research reliability.

| Check | Observed result |
| --- | --- |
| Unit/adapter/pipeline tests | 12 passed; provider transport explicitly mocked |
| Browser end-to-end tests | 3 passed: demo citation/report, upload/persistence, API origin/missing-provider handling |
| ESLint | Passed |
| Production build and TypeScript | Passed |
| Desktop/mobile visual QA | No captured JavaScript errors; no horizontal overflow at 390px; screenshots inspected |
| Four supplied research inputs | Parser-only observation artifacts retained under tests/trap-pack |
| Live Gemini analysis | Not run; key not configured at verification |
| Live akta.pro request | Not run; key not configured at verification |

The browser check caught an origin-normalization bug: valid requests from 127.0.0.1 were rejected when compared against Next.js's normalized request origin. The application now validates the original loopback Host header and compares Origin against it. The regression checks pass. Early browser runs also failed while the browser executable was still downloading; subsequent tests ran after installation completed.

Quoted-source provenance is validated in code. Semantic evidence support and resistance to conclusion manipulation still require live-model evaluation and human review. See tests/trap-pack/RESULTS.md; do not represent parser checks or synthetic demos as live evaluation passes.
