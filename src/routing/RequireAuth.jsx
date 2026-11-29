import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../auth/useAuth.js';

export default function RequireAuth() {
  const { role } = useAuth();
  return role ? <Outlet /> : <Navigate to="/login" replace />;
}
