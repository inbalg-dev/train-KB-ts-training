# train-kb-ts-training Provenance

This file satisfies the acceptance criteria of
[`Agentic-IT-Operations-RnD/train-KB#1`](https://github.com/Agentic-IT-Operations-RnD/train-KB/issues/1)
— *"Document fork provenance + capture source SHA in `docs/provenance.md`"*.

`train-kb-ts-training` is a clean snapshot of the
[`va-op-alpha-ts`](https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts)
TypeScript vertical-agent starter kit, used as a personal training environment
for the Agentic IT Operations onboarding labs.

## Source Snapshot

| Field | Value |
|---|---|
| Source repository | [`Agentic-IT-Operations-RnD/va-op-alpha-ts`](https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts) |
| Source branch | `main` |
| Source commit SHA | `991eff2ddc1c06bda5280c69cb3b1ed874f3d916` |
| Source commit date | `2026-05-25T07:14:12Z` |
| Source commit message | `Build fix` |
| Snapshot date | `2026-05-28` |
| Snapshot method | `rsync -a` copy excluding `.git/`, `node_modules/`, `dist/`, `build/`, `.next/`, `.cache/`, `coverage/`, `.artifacts/`, and `*.log` |
| Target repository | [`inbalg-dev/train-KB-ts-training`](https://github.com/inbalg-dev/train-KB-ts-training) |

To re-verify the source SHA at any time:

```bash
gh api repos/Agentic-IT-Operations-RnD/va-op-alpha-ts/commits/main --jq .sha
```

## Intentional Divergences

The following deviations from the upstream starter were made during bootstrap:

- **Clean git history.** The snapshot is the first commit on the
  `feat/1-fork-provenance` branch; no upstream commits were inherited.
- **`package.json`** — `name` field changed from `va-op-alpha-ts` to
  `train-kb-ts-training` to avoid clashing with the upstream package identity.
- **`README.md`** — a "Training fork" notice was prepended above the original
  starter content, pointing to this file and to Issue #1.
- **`docs/provenance.md`** — new file (this document).
- No source code under `src/`, configuration under `config/`, or CI workflows
  under `.github/workflows/` were modified by this bootstrap. Subsequent labs
  may introduce further divergences, which must be appended to the section
  above.

## Inherited Rules

The project keeps the starter-kit architecture and governance rules. New
contributors to this training fork should read, in order:

1. The upstream `va-op-alpha-ts` `README.md` (now preserved below the training
   notice in our `README.md`).
2. `AGENTS.md` — agent scaffolding and engineering principles inherited from
   the starter.
3. `CONTRIBUTING.md` — contribution flow.
4. `SECURITY.md` — security posture.
5. `docs/RUNBOOK.md`, `docs/COMPLIANCE.md`, `docs/THREAT_MODEL.md` — operational
   and assurance guides.
6. Any `.cursor/rules/*.mdc` files shipped with the starter.

## Provenance Update Rule

When any future lab introduces an intentional divergence from the upstream
snapshot — a renamed identifier, a new module skeleton, a removed file, a
changed configuration default — the change MUST be appended to the *Intentional
Divergences* section of this file in the same PR that introduces it.

If a future lab re-snapshots from a newer upstream commit, the *Source
Snapshot* table MUST be updated with the new SHA, date, and method, and the
previous snapshot's metadata should be preserved in a *Snapshot History*
subsection for auditability.

## Verification Performed for This PR

- Source SHA confirmed via `gh api repos/Agentic-IT-Operations-RnD/va-op-alpha-ts/commits/main --jq .sha`.
- Snapshot diff confirmed to differ from upstream only in: `README.md`,
  `package.json`, and the new `docs/provenance.md` (see the PR diff).
- `docs/provenance.md` renders correctly on GitHub (markdown link audit by
  inspection).
