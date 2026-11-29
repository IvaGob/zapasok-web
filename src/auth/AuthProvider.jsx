import { useMemo, useState } from 'react';
import { createApiClient } from '../api/client.js';
import { AuthContext } from './useAuth.js';

const request = createApiClient();

export default function AuthProvider({ children, initialRole }) {
  const [role, setRole] = useState(() =>
    initialRole === 'Employee' || initialRole === 'Owner' ? initialRole : null,
  );

  const session = useMemo(() => {
    const invalidateSession = () => setRole(null);
    return {
      invalidateSession,
      request,
      protectedRequest: createApiClient({ onUnauthorized: invalidateSession }),
    };
  }, []);

  return <AuthContext value={{ role, ...session }}>{children}</AuthContext>;
}
