import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);

// Pass a view-owned signal to signIn, signOut or resetPassword and abort it
// on detachment.
// Treat AbortError as cancellation of view feedback. The provider still
// reconciles a confirmed mutation with the session.
export function useAuth() {
  const auth = useContext(AuthContext);

  if (auth === null) {
    throw new Error('useAuth must be used within AuthProvider');
  }

  return { ...auth, role: auth.account?.role ?? null };
}
