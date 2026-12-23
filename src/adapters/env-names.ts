/** Environment variable names that no configuration may pass to a child. Shared by the agent, the checks and the composition. */

/** Variables that change what the child runs, reads or connects through; the adapter decides these. */
export const RESERVED_ENV = /^(HOME|PATH|TMPDIR|LANG|LC_.*|NODE_.*|LD_.*|DYLD_.*|XDG_.*|CLAUDE_CONFIG_DIR)$|PROXY/i;

/** Variables that carry orchestrator, Git or remote credentials. */
export const FORBIDDEN_ENV = /^(GIT_|GITLAB|GL_|CI_|DELIVERY|SSH_|GPG_|AWS_|GOOGLE_|AZURE_|NPM_|GH_|GITHUB_)|TOKEN|SECRET|PASSWORD|CREDENTIAL/i;

/** Names in this process's own environment that look like credentials; a same-user process can read them all. */
export const CREDENTIAL_LIKE = /TOKEN|KEY|SECRET|PASSWORD|PASSWD|CREDENTIAL|^(AWS_|GOOGLE_|GCP_|AZURE_|GH_|GITHUB_|GITLAB|GL_|NPM_|OPENAI_|ANTHROPIC_|SSH_AUTH|DOCKER_)/i;
