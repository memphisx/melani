import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge';
void broadcastResponseToMainFrame().catch(() => {
  document.body.textContent = 'Sign-in did not finish. Close this window and try again.';
});
