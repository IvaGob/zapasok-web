import { Navigate, Outlet } from 'react-router';
import { AuthContext, useAuth } from '../auth/useAuth.js';
import styles from './RequireAuth.module.css';

const failureMessages = {
  transport: 'Не вдалося з’єднатися із сервісом.',
  unavailable: 'Сервіс тимчасово недоступний.',
};

export default function RequireAuth() {
  const session = useAuth();
  const { phase, discoverSession, discoveryFailure } = session;

  if (phase === 'authenticated') {
    return (
      <AuthContext value={{ ...session, request: session.protectedRequest }}>
        <Outlet />
      </AuthContext>
    );
  }
  if (phase === 'anonymous') return <Navigate to="/login" replace />;

  const failed = phase === 'retryableFailure';
  return (
    <main>
      <p role="status">
        {failed
          ? (failureMessages[discoveryFailure] ??
            'Отримано неочікувану відповідь.')
          : 'Перевіряємо сеанс…'}
      </p>
      {failed && (
        <button
          type="button"
          className={styles.retry}
          onClick={discoverSession}
        >
          Спробувати ще раз
        </button>
      )}
    </main>
  );
}
