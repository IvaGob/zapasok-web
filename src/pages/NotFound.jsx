import PublicLayout from '../layouts/PublicLayout.jsx';
import RoutePlaceholder from './RoutePlaceholder.jsx';
import styles from './NotFound.module.css';

export default function NotFound() {
  return (
    <PublicLayout>
      <div className={styles.message}>
        <RoutePlaceholder
          title="404 — Сторінку не знайдено"
          description="Перевірте адресу сторінки."
        />
      </div>
    </PublicLayout>
  );
}
