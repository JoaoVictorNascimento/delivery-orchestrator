# POC-11B — Approved Content Integrity

- **Objective:** Extend snapshot approval with an immutable Git tree check before local publication.
- **Acceptance criteria:** Change files, finish writers, validate, seal the approved content, simulate approval, detect a later edit, require a new approval, commit the authorized content, verify the commit, and publish only that commit to a local remote. Cover staged, unstaged, untracked, deleted, binary, and unrelated files, plus granular commits and a moved HEAD.
- **Environment:** Disposable repository and a bare repository in the same temporary directory. Git 2.51.0. No network remote.
- **Tool versions:** Python 3.13.5.
- **Reproduction:** `experiments/technical-feasibility/round2/approval_integrity.py` through the local suite. Round 1 `poc11_snapshot_approval.py` still passes and remains the fingerprint-only baseline.
- **Sanitized evidence:** The sealed tree kept the staged hunk, an added file, a binary blob, and a deletion. The unstaged second hunk and an unrelated untracked file stayed out of the commit. Editing the worktree changed the fingerprint and a resealed tree, so the old approval did not describe the new content. Publishing the baseline SHA was rejected. Publishing the authorized SHA to the local bare repository stored that SHA. Moving HEAD off that commit made publication fail the tree check.
- **Observed results:** A worktree fingerprint detects drift. It does not prove which commit will be published: an older HEAD can fail the tree check while worktree bytes still look familiar. The candidate strategy is to record the approved tree, create commits whose trees are that tree or an approved sequence ending in it, and publish only after `commit^{tree}` matches.
- **Limitations:** This is not a kernel-level race proof. Another process can still change refs if ownership is not held. Granular commits are authorized only as ancestors of the verified final commit in this experiment.
- **Security considerations:** The bare remote path had to stay inside the temporary sandbox. Network remotes are refused by the experiment helper.
- **Remaining risks:** Publication of a matching tree to the wrong branch, or a force update of a remote ref, is outside this local test.
- **Architectural implications:** Bind approval to a Git tree and parent. Recompute before commit. Verify the immutable commit before publication. Keep unrelated user changes out of the sealed path set.
- **Classification:** **PASS** for local commit integrity and local publication. It is not a GitLab publication proof.
