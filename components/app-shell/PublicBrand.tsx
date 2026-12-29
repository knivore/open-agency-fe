import StandaloneThemeToggle from '@/components/theme/StandaloneThemeToggle';
import AgencyMark from './AgencyMark';
import styles from './publicBrand.module.css';

export function AgencyWordmark() {
  return (
    <span className={`agency-display ${styles.wordmark}`}>
      <AgencyMark />
      Open Agency
    </span>
  );
}

export function PublicThemeToggle() {
  return (
    <StandaloneThemeToggle className="size-11 border-current/20 bg-transparent text-foreground shadow-none hover:bg-foreground/5" />
  );
}
