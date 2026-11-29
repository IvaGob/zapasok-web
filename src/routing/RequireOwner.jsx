import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../auth/useAuth.js';

export default function RequireOwner() {
  const { role } = useAuth();
  return role === 'Owner' ? <Outlet /> : <Navigate to="/" replace />;
}
