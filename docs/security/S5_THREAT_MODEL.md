# S5 Threat Model: GitLab Laboratory

Safety gate of the [acceleration plan](../ACCELERATION_PLAN.md) for the GitLab adapter (`src/adapters/gitlab/`) and the push of the Git adapter (`src/adapters/git/repository.ts`). Builds on the [S4 model](S4_THREAT_MODEL.md). No real GitLab was used: everything was tested against an in-process fake on 127.0.0.1 (REST subset, plus the real `git http-backend` over a bare repository).

## Assets and adversaries

Assets: the GitLab token, the lab project's branches, the integrity of "merge-ready" evidence.

Adversaries: honest mistakes (wrong branch, stale revision, retry after a lost response); repository content (config, hooks) that tries to redirect or capture a remote operation; **other people's text in GitLab** (MR titles, branch names, discussion bodies, job names); a server answer that is incomplete, malformed, redirecting or hostile. Not contained: a hostile process running as the same user (it can read the token's source as the adapter can), a compromised GitLab instance, or a token with more scope than recommended.

## Credential

| Question | Answer |
|---|---|
| Source | An environment variable, or a file that must be a regular file, owned by the user, mode 0600, opened with `O_NOFOLLOW`. Never argv. |
| Shape | `A-Z a-z 0-9 _ . -`, 8 to 512 characters, so it cannot inject header or argument text. |
| In memory | A `Secret` object; `toString`, `toJSON` and `util.inspect` print `[redacted token]`. `reveal()` is called only where a request or Git environment is built. |
| Exposure to child processes | Git receives it as `GIT_CONFIG_COUNT/KEY/VALUE` (`http.<pinned URL>.extraHeader`, so it is sent only to that URL) in its own environment only. It is never in argv (tested with a Git shim that records argv), never in a URL, never written to `.git` (tested by scanning the directory). The rest of the environment stays the S4 allow-list. Configured checks do not get it. |
| Logs, errors, records | Adapter errors never include response bodies; Git stderr, including the server's `remote:` lines, passes through `redact` (raw, Base64 and URL-encoded forms) and is cleaned and cut to 500 characters before it is thrown. Delivery records store only the MR's number, URL and revisions. |
| Scope to request | A project access token with role Developer and scope `api` (GitLab has no narrower scope that allows creating merge requests). `read_api` alone cannot push or open an MR. Short expiry; revoke after the lab. |
| Not done | The token is not cached on disk by the adapter; rotating it requires restarting the process. A process that can read the environment file or variable can read the token. |

## Host pinning and TLS

One `LabConfig` produces both the REST client and the Git remote URL, so the API and the push can only reach the same origin. The origin must be https, without credentials, path, query or fragment; the project must be a `group/project` path without `.` or `..` segments. Plain http is accepted only for a loopback host and only when the test flag is set. Construction fails if `NODE_TLS_REJECT_UNAUTHORIZED=0`. REST uses `redirect: 'manual'` and treats any 3xx as an error; Git runs with `http.followRedirects=false`, `http.sslVerify=true`, no proxy and no credential helper. Tests show an HTTP redirect target receives no request. Residual: trust of the system CA store; no certificate pinning.

The remote URL never comes from the repository's own remotes (`origin` is ignored; tested). Repository configuration that could redirect or capture a remote operation (`url.*`, `credential.*`, `http.*`, `push.*`, `protocol.*`, `transfer.*`, includes, `core.askpass`, `core.sshcommand`, per-remote proxy and helper settings, and any `remote.<name>.*` whose name is not a plain nickname) makes push and remote reads refuse before any network access. The last rule matters because Git looks a URL up as a remote name: `remote.<pinned URL>.url` or `.pushurl` redirects the pinned URL (the independent review reproduced this against an earlier commit, which also sent the token to the new host). The URL-scoped header is the second line of defence: a redirected request carries no credential (tested with the refusal bypassed). Residual: the check reads the configuration before Git runs, so a same-user process editing it in between is not contained.

## Writes that exist

| Write | Control |
|---|---|
| `git push <pinned url> <revision>:refs/heads/<branch>` | Never forced: no `+`, no `--force*`; a non-fast-forward is refused by Git and the remote is left unchanged. The revision must be a full ID; the branch must pass `check-ref-format` and not start with `-` or `+`; the local branch must be that branch at that revision (checked under the S4 writer lock); integration branches (`main`, `master`, `develop`, `trunk`, `production`, `release`, plus configured ones) are refused, as are the delivery's target branch and the project's default branch (read with `ls-remote --symref`; unknown means no push). Hooks off, no tags, no submodule recursion. The remote head is re-read afterwards (exact ref name only) and must equal the revision. |
| `POST merge_requests` | Only after a lookup for the same source/target pair; a 409 or a lost response leads to adopting the existing MR. Fixed body shape built with `JSON.stringify`, `remove_source_branch: false`, no squash, title cleaned and truncated. |

Every other call is a GET. There is no merge, approve, comment, resolve, close, branch delete or branch protection change. The two writes can be undone only by a person in GitLab (close the MR, delete the branch).

## Evidence rules (unknown stays unknown)

- A merge request's `headRevision` is returned only when `diff_refs.head_sha` equals `sha`, the MR is not `preparing`, and the source branch head read through the API equals `sha`. Otherwise `GitLabPending` is raised after a bounded wait. From the merge request lookup or creation this is an adapter failure like any other: the delivery becomes **Blocked**, and reconciliation asks again (no duplicate, since the lookup comes first). In evidence, an unprocessed MR reports the revision `unprocessed`, which matches nothing, so readiness is indeterminate. The revision is always the one GitLab reports, never the caller's.
- Pagination: a page-header that is missing or inconsistent, a non-array page, more than 10 pages of 100, or an oversized response is `Incomplete`. Branch lists raise it; discussions and pipeline jobs become `null` in evidence (never `[]`); approvals become `null` counts.
- In the lookup, a merge request from a fork (`source_project_id` differs or is null), a closed one or one for another pair is ignored, so it can neither be adopted nor block ours, even if the server ignored the filters. One of ours that is malformed or has a URL outside the pinned host is an error. Two open MRs for one pair is an error.
- Jobs: `allow_failure` absent means requiredness `unknown`; an unrecognized status is `running`, never success; the newest pipeline is used, and a pipeline entry that cannot be read makes the pipeline `null`. Trigger (bridge) jobs count with their downstream pipeline's status, and a pipeline whose own status is not `success` adds a required `pipeline status` job, so it cannot be ready. Mergeability: only `mergeable` is yes; unrecognized values are unknown.
- Approvals given are `approvals_required - approvals_left`, never the length of `approved_by`; if `approved`, `approvals_left` and `approved_by` disagree or are missing, the counts are unknown. Approvals are counted only if the lab config states that the project removes approvals on push (`approvalsResetOnPush`), unless none are required. Otherwise a stale approval could be counted for a new revision. Residual: this flag is a statement about the project, which the adapter cannot verify.
- Review: derived from resolvable discussions (any unresolved: changes requested; list unavailable: pending). GitLab has no other review signal in the REST data used here.

## Attacker-controlled text

MR titles, branch names, discussion bodies and job names are other people's text.
- Branch names and titles are only sent as encoded query values or JSON, never interpolated into paths or shell.
- Branch names with control or format characters are not offered as targets (they cannot be shown faithfully). Discussion bodies become `Finding.summary`: control, format (bidirectional, zero-width, tag) and line-separator characters removed, whitespace collapsed, 200 characters. Discussion IDs must be hex, so they cannot carry path or markup. Job names are cleaned and limited to 100 characters.
- A cleaned summary can still contain persuasive text. **S6 must treat finding summaries as untrusted data in an agent prompt**, never as instructions, and the agent still cannot push or comment (the orchestrator does). No finding text is ever used to build a command, URL or branch name.
- Response bodies larger than 2 MiB and non-JSON bodies are refused; every request has a timeout.

## Residual risks and unverified

- Never run against real GitLab: field names and behaviors (`detailed_merge_status`, `diff_refs`, pagination headers, the approvals endpoint on the lab's edition and version, Basic auth with a project access token over Git HTTP) follow the public API documentation and need the manual lab run below.
- On some GitLab editions `approved` may be false when no approval is required; that would read as unknown and block readiness. Check in the lab.
- Only the newest pipeline of the revision is judged; an older failed pipeline of another kind on the same commit is not.
- The fake serves Git over loopback http; real TLS validation is Node's and Git's own and is untested here.
- A token with excessive scope could do more than the adapter does; the adapter cannot restrict it.
- A second writer pushing to the same lab branch between the check and the push is stopped by Git's fast-forward rule, not by a lock.
- `git push` of a revision reachable from other refs also uploads its ancestors that the remote lacks; this is normal Git, but the content of those commits becomes visible to the lab project.

## Manual lab procedure (needs separate owner approval; not part of S5's tests)

1. Create a disposable GitLab project with synthetic content only, and a project access token (Developer, `api`, short expiry). Do not use corporate projects.
2. Store the token in a file with mode 0600 outside every working copy, or in an environment variable of the process that runs the orchestrator.
3. Create a disposable local clone. Configure `createLab({ baseUrl, project }, { kind: 'file', path })` and pass `remote` to `GitRepository`.
4. Run a delivery on a `feature/*` branch targeting a lab branch other than the default one, with the lab's approvals rules disabled or `approvalsResetOnPush` set only after confirming the project setting.
5. Verify: the branch and one MR exist; repeating the step creates no second MR; a re-run after killing the process mid-push finds the same MR; evidence shows the pipeline jobs and discussions; an unresolved discussion blocks readiness; nothing is pushed to the default branch.
6. Revoke the token and delete the project.
