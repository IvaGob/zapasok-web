import styles from './PublicLayout.module.css';

export default function PublicLayout({ children }) {
  return <main className={styles.main}>{children}</main>;
}
