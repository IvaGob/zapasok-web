import styles from './PublicLayout.module.css';

const examples = [
  ['Молоко 3,2 %', '2 л спливають сьогодні', 'Сьогодні'],
  ['Кавове зерно', 'вистачить на 2,5 дня', 'Критично'],
  ['Круасани', 'використати першими', 'До 19.11'],
];

export default function PublicLayout({ children, branded = false }) {
  if (!branded) return <main className={styles.main}>{children}</main>;

  return (
    <div className={styles.layout}>
      <div className={styles.brand}>
        <span className={styles.mark} aria-hidden="true">
          <svg
            viewBox="0 0 32 32"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 16 7 7L27 7" />
          </svg>
        </span>
        <strong>ЗапасОк</strong>
        <p>Облік запасів і термінів придатності</p>
      </div>
      <div className={styles.promo}>
        <p className={styles.pitch}>
          Знайте, що закінчується
          <br className={styles.pitchBreak} /> і що зіпсується,
          <br className={styles.pitchBreak} /> до того, як це сталося
        </p>
        <p className={styles.description}>
          Облік запасів і термінів придатності для кав’ярень, пекарень і
          невеликих магазинів.
        </p>
      </div>
      <ul className={styles.examples} aria-label="Приклади попереджень">
        {examples.map(([product, summary, badge]) => (
          <li key={product}>
            <div>
              <strong>{product}</strong>
              <p>{summary}</p>
            </div>
            <span>{badge}</span>
          </li>
        ))}
      </ul>
      <main className={styles.content}>{children}</main>
      <footer className={styles.venue}>Кав’ярня «Сім зерен»</footer>
      <p className={styles.copyright}>© 2026 ЗапасОк</p>
    </div>
  );
}
