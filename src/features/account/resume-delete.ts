// A guest whose session is too old to delete a Google account signs out and back in with Google.
// This remembers, for this app run only, that they were in the middle of deleting, so the app
// returns them to the Delete account section once the new session is active.
let isResumePending = false;

export function markDeleteResume(): void {
  isResumePending = true;
}

export function isDeleteResumePending(): boolean {
  return isResumePending;
}

export function clearDeleteResume(): void {
  isResumePending = false;
}
