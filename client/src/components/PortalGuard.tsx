import { Navigate } from 'react-router-dom';
import { hasStudentToken } from '../api/student';
import type { ReactNode } from 'react';

/** Keeps the portal behind login: no student token → back to /portal/login. */
export default function PortalGuard({ children }: { children: ReactNode }) {
  if (!hasStudentToken()) return <Navigate to="/portal/login" replace />;
  return <>{children}</>;
}
