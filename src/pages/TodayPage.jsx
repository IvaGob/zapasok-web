import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/useAuth.js';
import { createTodayEndpoints } from '../api/todayEndpoints.js';
import styles from './TodayPage.module.css';

const unitLabels = { KG: 'кг', L: 'л', PCS: 'шт' };
const numberFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
});
const countFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
});

function formatNumber(value) {
  return numberFormatter.format(value);
}
function formatCount(value) {
  return countFormatter.format(value);
}
function formatUnit(unit) {
  return unitLabels[unit] ?? unit;
}
function pluralDays(value) {
  const formatted = formatNumber(value);
  if (!Number.isInteger(value)) return `${formatted} дня`;
  if (value === 1) return `${formatted} день`;
  const last = value % 10;
  const lastTwo = value % 100;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${formatted} дні`;
  }
  return `${formatted} днів`;
}
function pluralCount(value, [one, few, many]) {
  const formatted = formatCount(value);
  if (!Number.isInteger(value)) return `${formatted} ${few}`;
  if (value === 1) return `${formatted} ${one}`;
  const last = value % 10;
  const lastTwo = value % 100;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${formatted} ${few}`;
  }
  return `${formatted} ${many}`;
}
function formatDayMonth(dateString) {
  const parts = dateString.split('-');
  return `${Number(parts[2])}.${Number(parts[1])}`;
}
function formatDayMonthPadded(dateString) {
  const parts = dateString.split('-');
  return `${String(Number(parts[2])).padStart(2, '0')}.${String(Number(parts[1])).padStart(2, '0')}`;
}
function formatBusinessDate(businessDate, timeZone) {
  const date = new Date(`${businessDate}T12:00:00Z`);
  const weekdayRaw = new Intl.DateTimeFormat('uk-UA', {
    timeZone,
    weekday: 'long',
  }).format(date);
  const weekday = weekdayRaw.charAt(0).toUpperCase() + weekdayRaw.slice(1);
  const dayMonth = new Intl.DateTimeFormat('uk-UA', {
    timeZone,
    day: 'numeric',
    month: 'long',
  }).format(date);
  return `${weekday}, ${dayMonth}`;
}
function formatUpdatedTime(updatedAt, timeZone) {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(updatedAt));
}

function SummaryIcon({ path }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

const summaryCards = [
  {
    key: 'expiring',
    tone: 'danger',
    field: 'expiringTodayCount',
    desktopLabel: 'партії спливають сьогодні',
    mobileLabel: 'спливають',
    icon: 'M10 3L2.5 17h15L10 3z M10 8v4 M10 14.5v.5',
  },
  {
    key: 'useFirst',
    tone: 'warning',
    field: 'useFirstCount',
    desktopLabel: 'треба використати першими',
    mobileLabel: 'використати',
    icon: 'M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16z M10 6v4l3 2',
  },
  {
    key: 'lowStock',
    tone: 'success',
    field: 'lowStockCount',
    desktopLabel: 'продукти закінчуються',
    mobileLabel: 'закінчуються',
    icon: 'M3 16l4-5 3 3 5-7 M11 7h4v4',
  },
  {
    key: 'total',
    tone: 'neutral',
    field: 'totalProductsCount',
    desktopLabel: 'продуктів на складі',
    mobileLabel: '',
    icon: 'M2 6l8-4 8 4v8l-8 4-8-4z M2 6l8 4 8-4 M10 10v8',
  },
];

const alertGroups = [
  {
    key: 'expiringToday',
    tone: 'danger',
    title: 'Спливає сьогодні',
    countField: 'expiringTodayCount',
  },
  {
    key: 'useFirst',
    tone: 'warning',
    title: 'Використати першим',
    countField: 'useFirstCount',
  },
  {
    key: 'lowStock',
    tone: 'success',
    title: 'Закінчується',
    countField: 'lowStockCount',
  },
];

function ExpiringRow({ alert }) {
  const pill =
    alert.daysOverdue === 0 ? 'Сьогодні' : formatDayMonth(alert.expiryDate);
  const detail =
    alert.daysOverdue > 0
      ? `${formatNumber(alert.remainingQuantity)} ${formatUnit(alert.unit)} · прострочено на ${pluralDays(alert.daysOverdue)}`
      : `${formatNumber(alert.remainingQuantity)} ${formatUnit(alert.unit)} з партії від ${formatDayMonth(alert.receivedDate)}`;
  return (
    <li className={styles.row}>
      <div className={styles.rowText}>
        <span className={styles.productName}>{alert.productName}</span>
        <span className={styles.detail}>{detail}</span>
      </div>
      <span className={`${styles.pill} ${styles.dangerPill}`}>{pill}</span>
    </li>
  );
}

function UseFirstRow({ alert }) {
  return (
    <li className={styles.row}>
      <div className={styles.rowText}>
        <span className={styles.productName}>{alert.productName}</span>
        <span className={styles.detail}>
          Не встигнете {formatNumber(alert.atRiskQuantity)}{' '}
          {formatUnit(alert.unit)} з{' '}
          {formatNumber(alert.batchRemainingQuantity)}
        </span>
      </div>
      <span className={`${styles.pill} ${styles.warningPill}`}>
        До {formatDayMonth(alert.expiryDate)}
      </span>
    </li>
  );
}

function LowStockRow({ alert, isOwner }) {
  const isCritical = alert.status === 'CRITICAL';
  const pill = isCritical ? 'Критично' : 'Мало';
  const detail =
    alert.daysRemaining === undefined || alert.daysRemaining === null
      ? 'Прогноз недоступний'
      : `Вистачить на ${pluralDays(alert.daysRemaining)}`;
  const recommended =
    isOwner && alert.recommendedOrderQuantity != null
      ? `купити ${formatNumber(alert.recommendedOrderQuantity)} ${formatUnit(alert.unit)}`
      : null;
  return (
    <li className={styles.row}>
      <div className={styles.rowText}>
        <span className={styles.productName}>{alert.productName}</span>
        <span className={styles.detail}>
          {detail}
          {recommended && (
            <span>
              {' · '}
              {recommended}
            </span>
          )}
        </span>
      </div>
      <span
        className={`${styles.pill} ${isCritical ? styles.dangerPill : styles.warningPill}`}
      >
        {pill}
      </span>
    </li>
  );
}

function AlertGroup({ group, data, isOwner }) {
  const count = data.summary[group.countField];
  const rows = data[group.key];
  return (
    <section
      className={`${styles.group} ${styles[group.tone]}`}
      aria-label={group.title}
    >
      <h2 className={styles.groupHeading}>
        <span className={styles.dot} aria-hidden="true" />
        <span>{group.title}</span>
        <span className={styles.groupCount}>{formatCount(count)}</span>
      </h2>
      <div className={styles.groupCard}>
        {rows.length === 0 ? (
          <p className={styles.emptyGroup}>Немає записів</p>
        ) : (
          <ul className={styles.rows}>
            {group.key === 'expiringToday' &&
              rows.map((alert) => (
                <ExpiringRow
                  key={`${alert.productId}-${alert.batchId}`}
                  alert={alert}
                />
              ))}
            {group.key === 'useFirst' &&
              rows.map((alert) => (
                <UseFirstRow
                  key={`${alert.productId}-${alert.batchId}`}
                  alert={alert}
                />
              ))}
            {group.key === 'lowStock' &&
              rows.map((alert) => (
                <LowStockRow
                  key={alert.productId}
                  alert={alert}
                  isOwner={isOwner}
                />
              ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function PurchaseBanner({ banner }) {
  const urgent = banner.urgentNotice;
  return (
    <section className={styles.purchaseBanner} aria-label="Список закупівель">
      <div className={styles.bannerText}>
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          focusable="false"
          aria-hidden="true"
        >
          <path d="M2 3h2l2.2 10.2a1 1 0 0 0 1 .8h7.9a1 1 0 0 0 1-.8L17.5 7H6" />
          <circle cx="8" cy="17" r="1" />
          <circle cx="15" cy="17" r="1" />
        </svg>
        <p className={styles.bannerTitle}>
          {`Список закупівель готовий: ${pluralCount(banner.suppliersCount, ['постачальник', 'постачальника', 'постачальників'])}, ${pluralCount(banner.itemsCount, ['позиція', 'позиції', 'позицій'])}`}
        </p>
        {urgent && (
          <p className={styles.bannerUrgent}>
            {`${urgent.productName}: постачальник везе ${pluralDays(urgent.supplierDeliveryDays)}, а запасу на ${pluralDays(urgent.daysRemaining)}`}
          </p>
        )}
      </div>
      <Link to="/purchase" className={styles.bannerButton}>
        Відкрити список
      </Link>
    </section>
  );
}

function ConsumptionChartSection({ chart }) {
  const unit = formatUnit(chart.unit);
  const max = Math.max(
    chart.average7Days,
    ...chart.points.map((point) => point.usedQuantity),
  );
  const averagePercent =
    max > 0 ? Math.min(100, Math.max(0, (chart.average7Days / max) * 100)) : 0;
  return (
    <section
      className={styles.chartCard}
      aria-label={`Витрата ${chart.productName} за 14 днів`}
    >
      <h2 className={styles.chartTitle}>
        {`Витрата ${chart.productName} за 14 днів`}
      </h2>
      <p className={styles.chartSubtitle}>
        {`Середнє за 7 днів: ${formatNumber(chart.average7Days)} ${unit} на день`}
      </p>
      <div className={styles.chartPlot}>
        <span
          className={styles.avgLine}
          aria-hidden="true"
          style={{ bottom: `${averagePercent}%` }}
        />
        <span
          className={styles.avgLabel}
          aria-hidden="true"
          style={{ bottom: `${averagePercent}%` }}
        >
          {`середнє ${formatNumber(chart.average7Days)} ${unit}`}
        </span>
        <ul className={styles.chartBars} aria-label="Кількість за день">
          {chart.points.map((point, index) => {
            const percent =
              max > 0 && point.usedQuantity > 0
                ? Math.max(0, (point.usedQuantity / max) * 100)
                : 0;
            return (
              <li
                key={point.date}
                className={styles.chartBarItem}
                aria-label={`${formatDayMonth(point.date)}: ${formatNumber(point.usedQuantity)} ${unit}`}
              >
                <span
                  aria-hidden="true"
                  className={`${styles.chartBar} ${index >= 7 ? styles.chartBarRecent : ''}`}
                  style={{ blockSize: `${percent}%` }}
                />
              </li>
            );
          })}
        </ul>
        <ul className={styles.chartDates} aria-hidden="true">
          {chart.points.map((point) => (
            <li key={point.date}>{formatDayMonthPadded(point.date)}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function TodayPage() {
  const auth = useAuth();
  const isOwner = auth.role === 'Owner';
  const requestFn = auth.protectedRequest ?? auth.request;
  const endpoints = useMemo(() => createTodayEndpoints(requestFn), [requestFn]);
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const alertsRef = useRef(null);

  useEffect(() => {
    const controller = new globalThis.AbortController();
    let active = true;
    endpoints
      .getToday({ signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setState({ status: 'ready', data, error: null });
      })
      .catch((error) => {
        if (!active) return;
        if (error?.name === 'AbortError') return;
        if (error?.status === 401) return;
        setState({ status: 'error', data: null, error });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, endpoints]);

  const denied =
    state.status === 'error' &&
    state.error &&
    (state.error.status === 403 || state.error.code === 'FORBIDDEN');

  function handleRetry() {
    setState({ status: 'loading', data: null, error: null });
    setAttempt((value) => value + 1);
  }

  function handleBellClick(event) {
    event.preventDefault();
    alertsRef.current?.focus();
  }

  const data = state.data;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h1>Сьогодні</h1>
          {data && (
            <p className={styles.subtitle}>
              {formatBusinessDate(data.businessDate, data.businessTimeZone)}
              {data.updatedAt && (
                <span className={styles.updatedAt}>
                  {' · дані оновлено о '}
                  {formatUpdatedTime(data.updatedAt, data.businessTimeZone)}
                </span>
              )}
            </p>
          )}
        </div>
        {data && (
          <div className={styles.headerActions}>
            <Link to="/shift" className={styles.shiftLink}>
              Закрити зміну
            </Link>
            <a
              href="#today-alerts"
              className={styles.bell}
              aria-label={`Перейти до сповіщень: ${formatCount(data.alertsCount)}`}
              onClick={handleBellClick}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                focusable="false"
                aria-hidden="true"
              >
                <path d="M10 2a5 5 0 0 0-5 5v3L3.5 13h13L15 10V7a5 5 0 0 0-5-5z M8.5 15a1.5 1.5 0 0 0 3 0" />
              </svg>
              {data.alertsCount > 0 && (
                <span className={styles.badge} aria-hidden="true">
                  {formatCount(data.alertsCount)}
                </span>
              )}
            </a>
          </div>
        )}
      </div>

      {state.status === 'loading' && (
        <p role="status" className={styles.statusMessage}>
          Завантаження…
        </p>
      )}

      {denied && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            Доступ заборонено. У вас немає прав для перегляду цієї сторінки.
          </p>
        </div>
      )}

      {state.status === 'error' && !denied && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            Не вдалося завантажити дані. Спробуйте ще раз.
          </p>
          <button
            type="button"
            className={styles.retryButton}
            onClick={handleRetry}
          >
            Спробувати ще раз
          </button>
        </div>
      )}

      {data && state.status === 'ready' && (
        <>
          <ul className={styles.summary} aria-label="Підсумок за сьогодні">
            {summaryCards.map((card) => (
              <li
                key={card.key}
                className={`${styles.summaryCard} ${styles[card.tone]} ${card.key === 'total' ? styles.totalCard : ''}`}
              >
                <span className={styles.summaryTop}>
                  <span className={styles.iconChip}>
                    <SummaryIcon path={card.icon} />
                  </span>
                  <span className={styles.summaryValue}>
                    {formatCount(data.summary[card.field])}
                  </span>
                </span>
                <span className={styles.desktopLabel}>{card.desktopLabel}</span>
                {card.mobileLabel && (
                  <span className={styles.mobileLabel}>{card.mobileLabel}</span>
                )}
              </li>
            ))}
          </ul>

          {data.alertsCount === 0 && (
            <p className={styles.emptyMessage}>
              Сповіщень немає — усе в порядку
            </p>
          )}

          <div
            id="today-alerts"
            ref={alertsRef}
            tabIndex={-1}
            role="region"
            aria-label="Групи сповіщень"
            className={styles.alertsRegion}
          >
            <div className={styles.groups}>
              {alertGroups.map((group) => (
                <AlertGroup
                  key={group.key}
                  group={group}
                  data={data}
                  isOwner={isOwner}
                />
              ))}
            </div>
          </div>

          {isOwner && data.purchaseBanner && (
            <PurchaseBanner banner={data.purchaseBanner} />
          )}

          {data.consumptionChart && (
            <ConsumptionChartSection chart={data.consumptionChart} />
          )}
        </>
      )}
    </div>
  );
}
