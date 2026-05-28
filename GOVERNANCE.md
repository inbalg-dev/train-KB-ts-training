# Governance

## Maintainer model

`va-op-alpha-ts` is governed by a lightweight maintainer model. Maintainers
own release quality, security posture, issue triage, and merge decisions.

## Roles

- **Maintainer** — may merge PRs, cut releases, rotate secrets, and approve
  security fixes.
- **Reviewer** — may approve PRs and request changes.
- **Contributor** — may open issues and PRs under the contribution policy.

## Decision process

1. Routine changes: one maintainer approval plus green CI.
2. Security-sensitive changes: two maintainer approvals plus security scans.
3. Breaking API changes: ADR required under `docs/adr/`, followed by two
   maintainer approvals.
4. Emergency security fixes: security maintainer may merge after focused CI;
   retrospective ADR follows within 72 hours.

## Release process

Releases follow Conventional Commits and semantic-release. Every release must
include SLSA provenance, SBOM, signature, changelog notes, and certification
links when applicable.
