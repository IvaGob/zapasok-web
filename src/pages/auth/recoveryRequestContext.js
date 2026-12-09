// Transient, in-memory context for the recovery confirmation view.
//
// Per data-model.md ("Recovery admission"): "Frontend keeps submitted
// address and deadline only in memory. Mask locally from the submitted
// address. Use the published retry metadata and approved fallback."
// The confirmation view derives the remaining wait from this deadline;
// a direct entry or reload without context falls back to the
// recovery-form and login actions (data-model.md, "Frontend transitions").
// Nothing here may be persisted to web storage or router state.

let context = null;

export function setRecoveryRequestContext({ email, deadline }) {
  context = { email, deadline };
}

export function getRecoveryRequestContext() {
  return context;
}

export function clearRecoveryRequestContext() {
  context = null;
}
