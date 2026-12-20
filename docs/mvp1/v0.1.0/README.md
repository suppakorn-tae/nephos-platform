# v0.1.0 · Standalone cluster

[Roadmap](../README.md)

Install on a clean host. Initialize, join and restart three voters. Transfer leadership, isolate the former leader and prove only the quorum can commit. Check both locked builds and static shell. Ship Strata only.

Order | Task | Package
---:|---|---
41 | [N01-01 · Create locked axum binary](N01.md#n01-01) | Build the API shell
42 | [N01-02 · Define RFC 9457 error mapping](N01.md#n01-02) | Build the API shell
43 | [N01-03 · Mount /api/v1](N01.md#n01-03) | Build the API shell
44 | [N01-04 · Add fake session extractor](N01.md#n01-04) | Build the API shell
45 | [N01-05 · Serve an injected static directory](N01.md#n01-05) | Build the API shell
46 | [N01-06 · Add protected route wrapper](N01.md#n01-06) | Build the API shell
47 | [N02-01 · Pin pnpm and Next.js in web](N02.md#n02-01) | Export the dashboard shell
48 | [N02-02 · Configure static export](N02.md#n02-02) | Export the dashboard shell
49 | [N02-03 · Generate typed OpenAPI client](N02.md#n02-03) | Export the dashboard shell
50 | [N02-04 · Wire Tailwind and shared shadcn controls](N02.md#n02-04) | Export the dashboard shell
51 | [N02-05 · Map F1 and F2 tokens](N02.md#n02-05) | Export the dashboard shell
52 | [N02-06 · Build finite route shells under Suspense](N02.md#n02-06) | Export the dashboard shell
53 | [N02-07 · Add the component and browser test harness](N02.md#n02-07) | Export the dashboard shell
54 | [N03-01 · Generate Rust bindings from the pinned descriptor](N03.md#n03-01) | Open the application store
55 | [N03-02 · Create disposable SQLite migration runner](N03.md#n03-02) | Open the application store
56 | [N03-03 · Expose snapshot read interface](N03.md#n03-03) | Open the application store
57 | [N03-04 · Implement fake versioned proposal transport](N03.md#n03-04) | Open the application store
58 | [N03-05 · Restore an isolated copy](N03.md#n03-05) | Open the application store
59 | [Q01-01 · Extract MVP 1 OpenAPI inventory](Q01.md#q01-01) | Track runtime evidence
60 | [Q01-02 · Parse the TSV screen index](Q01.md#q01-02) | Track runtime evidence
61 | [Q01-03 · Validate evidence rows](Q01.md#q01-03) | Track runtime evidence
62 | [Q01-04 · Report missing evidence in CI](Q01.md#q01-04) | Track runtime evidence
63 | [R1-demo · Demonstrate v0.1.0](R1.md#r1-demo) | Standalone cluster
64 | [R1-evidence · Check evidence for v0.1.0](R1.md#r1-evidence) | Standalone cluster
65 | [R1-ship · Record approved release v0.1.0](R1.md#r1-ship) | Standalone cluster
