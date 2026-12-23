<!-- Repository ownership and release coordination for Nephos and Strata. -->

# Nephos and Strata repository plan

Use two repositories under the same GitHub owner. Each repository has its own CI and release cycle.

| Repository | Owns |
| --- | --- |
| `strata` | The standalone daemon, `stratactl`, and the versioned `strata.v1` gRPC contract |
| `nephos-platform` | The cloud API, dashboard, and Nephos CLI |

## Releases and CI

1. Strata publishes a tagged GitHub release containing the `strata.v1` contract. Nephos pins a specific Strata release and uses it for builds and integration tests. [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)
2. When Strata publishes a release, its workflow sends a `repository_dispatch` event to Nephos with the release tag. Use a GitHub App installation token scoped to the destination repository. [GitHub Actions dispatch](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#repository_dispatch) · [Dispatch permissions](https://docs.github.com/en/rest/repos/repos#create-a-repository-dispatch-event)
3. Nephos runs compatibility tests against the candidate release. The supported version changes when the upgrade PR passes CI and merges.

## Starting point

Follow the [implementation handoff](implementation-handoff.md) for the reference revision, per-module reuse checks, sequencing and release evidence. Start Strata independently. Only bring reviewed and tested Nephos code into the new application.

## Bootstrap

The local directories are `nephos-platform/` and `strata/`. Their public GitHub targets are `suppakorn-tae/nephos-platform` and `suppakorn-tae/strata`. The existing public `suppakorn-tae/nephos` repository remains separate.

See the [CI plan](ci-plan.md). Both repositories are live. The [initial publication script](../../scripts/archive/publish-repositories.sh) is archived for reference. The application repositories own subsequent contract changes. The design directory retains the bootstrap snapshot.
