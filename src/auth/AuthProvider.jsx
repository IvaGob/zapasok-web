import { useState } from 'react';
import { AuthContext } from './useAuth.js';

export default function AuthProvider({ children, initialRole }) {
  const [role, setRole] = useState(() =>
    initialRole === 'Employee' || initialRole === 'Owner' ? initialRole : null,
  );

  function invalidateSession() {
    setRole(null);
  }

  return (
    <AuthContext value={{ role, invalidateSession }}>{children}</AuthContext>
  );
}
