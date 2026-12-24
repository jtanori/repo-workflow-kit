# Release process

> Optional template. Adapt to the project's deployment target.

1. Ensure the `{{project.defaultBranch}}` branch is green on required checks.
2. Update `CHANGELOG.md` under `[Unreleased]` and move entries to the new
   version.
3. Bump the version (if the project versions artifacts) and open a release PR
   bound to an issue; run `{{verifyCommandDisplay}}` or let CI run it.
4. Tag the merge commit and create the release notes from the changelog.
5. Verify the deployed artifact using the project's smoke checks; record the
   verification in the release issue/PR.
6. If a release needs a manual step, document it explicitly and never claim
   the manual step happened unless it was verified.
