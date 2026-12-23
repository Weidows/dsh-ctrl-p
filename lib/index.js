/**
 * dsh-ctrl-p - host half.
 *
 * The palette lives entirely in the browser: it reads the client's own
 * `sessions.list` / `workspaces.list` stores and navigates through
 * `uiWorkspace.openSession()`, so there is no host route to serve and nothing
 * to persist. This row exists so the Loader has a plugin to mount for the
 * bundle; its `dsh.client` half does the work.
 */
export const name = 'dsh-ctrl-p'

export function apply() {}
