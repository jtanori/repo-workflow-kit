# Security Policy

## Reporting a vulnerability

Please report security vulnerabilities **privately** through GitHub's private
vulnerability reporting:

<https://github.com/{{project.owner}}/{{project.repo}}/security/advisories/new>

Do **not** open a public issue, discussion, or pull request for a security
report. Include as much detail as you can: affected component/path, impact,
reproduction steps or a proof of concept, and any suggested mitigation. Do not
include secrets, production credentials, or real customer/tenant data.

## Scope

This policy covers the source code in this repository ({{project.name}}) and
any services deployed directly from the `{{project.defaultBranch}}` branch.
The following are generally out of scope unless they directly affect this
project:

- vulnerabilities in third-party services not controlled by this repository;
- social engineering, physical attacks, or denial-of-service requiring
  excessive traffic;
- findings from automated scanners without a demonstrated impact.

## Supported versions

Security fixes are applied to `{{project.defaultBranch}}` and the deployment
from that branch. Older commits or historical release artifacts are not
maintained unless explicitly stated.

## What to expect

- Aim to acknowledge reports within 5 business days.
- Investigate, ask for clarification if needed, and coordinate a fix and
  disclosure timeline with the reporter.
- Give a reasonable opportunity to remediate before public disclosure.

## Good-faith research

Good-faith security research is welcome. Avoid privacy violations, data
destruction, service disruption, and testing against real customer accounts or
data. Use test tenants/synthetic data and stop as soon as you confirm a
vulnerability.

## Repository security features

This repository expects the following GitHub features to be enabled:
private vulnerability reporting, secret scanning (with push protection and
validity checks where available), Dependabot alerts and security updates,
CodeQL/code scanning where supported, and a protected
`{{project.defaultBranch}}` ruleset. Operational details are documented in
`docs/operations/repository-security.md`.
