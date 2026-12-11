# Technical Feasibility Experiments

These isolated experiments support M02.1 only. They are not production modules. Run them from the repository root with Python 3 and Git installed:

```sh
python3 experiments/technical-feasibility/git/poc10_granular_git.py
python3 experiments/technical-feasibility/git/poc11_snapshot_approval.py
python3 experiments/technical-feasibility/knowledge/poc12_knowledge_isolation.py
python3 experiments/technical-feasibility/finding/validate_fixture.py
```

Each local script creates temporary synthetic state and removes it on exit through the host temporary-directory facility. No experiment uses this repository's working tree or remote. The optional Codex probe at `codex/poc02_codex_exec.py` calls the currently configured provider through the installed CLI and may consume account quota; it prints only event counts and allowlisted numeric usage fields. Its authentication source is not established by this repository. Do not run it unless the configured account/source is appropriate for the experiment.

Round 2 local checks, which do not call a model, are:

```sh
python3 experiments/technical-feasibility/round2/run_local_suite.py
```

Provider probes live in `experiments/technical-feasibility/round2/run_provider_probes.py` and are separate because they use the authenticated Cursor and Codex sessions.
