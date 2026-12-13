import { useEffect, useRef, useState } from 'react';
import {
  productCategories,
  productUnits,
  validateProductDraft,
} from '../api/productAdminEndpoints.js';
import styles from './ProductsAdminPage.module.css';

const fields = [
  { name: 'name', label: 'Назва продукту' },
  {
    name: 'category',
    label: 'Категорія продукту',
    options: Object.entries(productCategories),
  },
  {
    name: 'unit',
    label: 'Одиниця виміру',
    options: Object.entries(productUnits),
  },
  { name: 'supplierId', label: 'Постачальник' },
  { name: 'packageSize', label: 'Розмір упаковки', min: 0.001, step: 'any' },
  {
    name: 'initialDailyConsumption',
    label: 'Початкова витрата за день',
    min: 0,
    step: 'any',
  },
  {
    name: 'defaultShelfLifeDays',
    label: 'Термін придатності за замовчуванням (днів, необов’язково)',
    min: 1,
    step: 1,
    optional: true,
  },
];

function readDraft(form) {
  const values = new globalThis.FormData(form);
  const draft = {
    name: values.get('name'),
    category: values.get('category'),
    unit: values.get('unit'),
  };
  for (const field of fields.slice(3)) {
    const value = values.get(field.name);
    if (
      field.optional &&
      value === '' &&
      !form.elements.namedItem(field.name).validity.badInput
    )
      continue;
    draft[field.name] = value ? Number(value) : NaN;
  }
  return draft;
}

export default function ProductForm({
  endpoints,
  onCancel,
  onCreated,
  onUpdated,
  onCheckCatalog,
  product,
}) {
  const editing = product != null;
  const initialValues = editing
    ? {
        name: product.name,
        category: product.category,
        unit: product.unit,
        supplierId: String(product.supplierId),
        packageSize: product.packageSize,
        initialDailyConsumption: product.dailyConsumption,
        defaultShelfLifeDays: product.defaultShelfLifeDays ?? '',
      }
    : {};
  const [lookup, setLookup] = useState({ status: 'loading', items: [] });
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [fieldErrors, setFieldErrors] = useState({});
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const locked = useRef(false);
  const heading = useRef(null);

  useEffect(() => {
    heading.current.focus();
  }, []);

  useEffect(() => {
    const controller = new globalThis.AbortController();
    endpoints.listSuppliers({ signal: controller.signal }).then(
      (items) => {
        if (!controller.signal.aborted) setLookup({ status: 'ready', items });
      },
      (error) => {
        if (controller.signal.aborted || error?.status === 401) return;
        setLookup({
          status: error?.status === 403 ? 'denied' : 'error',
          items: [],
        });
      },
    );
    return () => controller.abort();
  }, [endpoints, lookupAttempt]);

  function reloadSuppliers() {
    setLookup({ status: 'loading', items: [] });
    setLookupAttempt((attempt) => attempt + 1);
  }

  async function submit(event) {
    event.preventDefault();
    if (locked.current || uncertain || lookup.items.length === 0) return;
    const draft = readDraft(event.currentTarget);
    const errors = validateProductDraft(draft);
    setFieldErrors(errors);
    setMessage('');
    if (Object.keys(errors).length) {
      event.currentTarget.elements.namedItem(Object.keys(errors)[0])?.focus();
      return;
    }

    locked.current = true;
    setPending(true);
    let confirmed = false;
    try {
      if (editing) {
        await endpoints.updateProduct(product.id, {
          ...draft,
          name: draft.name.trim(),
        });
      } else {
        await endpoints.createProduct({ ...draft, name: draft.name.trim() });
      }
      confirmed = true;
    } catch (error) {
      if (error?.beforeDispatch) {
        setMessage('Не вдалося підготувати запит. Спробуйте ще раз.');
      } else if (error?.status === 422) {
        setFieldErrors(error.fieldErrors ?? {});
        setMessage('Перевірте дані продукту та повторіть збереження.');
      } else if (error?.status === 404 && editing) {
        setUncertain(true);
        setMessage(
          'Не вдалося зберегти зміни: посилання на продукт або постачальника могло застаріти. Перевірте каталог перед новою спробою.',
        );
      } else if (error?.status === 404) {
        setFieldErrors({
          supplierId:
            'Цей постачальник більше недоступний. Оновіть список і оберіть постачальника.',
        });
        reloadSuppliers();
      } else if (error?.status === 403) {
        setMessage('Доступ заборонено або не вдалося підтвердити запит.');
      } else if (error?.status === 400 || error?.status === 415) {
        setMessage('Сервіс відхилив запит. Перевірте дані продукту.');
      } else if (error?.status !== 401) {
        setUncertain(true);
        setMessage(
          editing
            ? 'Продукт міг бути оновлений. Перевірте каталог перед новою спробою.'
            : 'Продукт міг бути створений. Перевірте каталог перед новою спробою.',
        );
      }
    } finally {
      locked.current = false;
      setPending(false);
    }
    if (confirmed) {
      if (editing) onUpdated?.();
      else onCreated();
    }
  }

  const supplierOptions = lookup.items.map(({ id, name }) => [id, name]);

  return (
    <form className={styles.productForm} onSubmit={submit} noValidate>
      <h2 ref={heading} tabIndex={-1}>
        {editing ? 'Редагувати продукт' : 'Новий продукт'}
      </h2>
      {lookup.status === 'loading' && (
        <p role="status">Завантаження постачальників…</p>
      )}
      {lookup.status === 'denied' && (
        <p role="alert">Доступ до списку постачальників заборонено.</p>
      )}
      {lookup.status === 'error' && (
        <p role="alert">Не вдалося завантажити список постачальників.</p>
      )}
      {lookup.status === 'ready' && supplierOptions.length === 0 && (
        <p role="status">
          Немає активних постачальників. Зберегти продукт неможливо.
        </p>
      )}
      <fieldset
        className={styles.formFields}
        disabled={pending || uncertain}
        aria-label="Дані продукту"
      >
        {fields.map(({ name, label, options, min, step, optional }) => {
          const choices = name === 'supplierId' ? supplierOptions : options;
          const id = `${editing ? 'edit' : 'new'}-product-${name}`;
          const error = fieldErrors[name];
          const props = {
            id,
            name,
            required: !optional,
            'aria-invalid': error ? true : undefined,
            'aria-describedby': error ? `${id}-error` : undefined,
          };
          return (
            <div className={styles.productField} key={name}>
              <label htmlFor={id}>{label}</label>
              {choices ? (
                <select
                  {...props}
                  key={
                    name === 'supplierId'
                      ? `${lookup.status}:${lookupAttempt}`
                      : undefined
                  }
                  defaultValue={initialValues[name]}
                  disabled={choices.length === 0}
                >
                  <option value="">Оберіть зі списку</option>
                  {choices.map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  {...props}
                  defaultValue={initialValues[name]}
                  type={min === undefined ? 'text' : 'number'}
                  min={min}
                  step={step}
                />
              )}
              {error && (
                <span
                  className={styles.errorText}
                  id={`${id}-error`}
                  role="alert"
                >
                  {error}
                </span>
              )}
            </div>
          );
        })}
      </fieldset>
      {message && (
        <p className={styles.errorText} role="alert">
          {message}
        </p>
      )}
      <div className={styles.formActions}>
        {uncertain ? (
          <button
            type="button"
            className={styles.primaryButton}
            onClick={onCheckCatalog}
          >
            Перевірити каталог
          </button>
        ) : (
          <>
            <button
              type="submit"
              className={styles.primaryButton}
              disabled={pending || supplierOptions.length === 0}
            >
              {pending
                ? 'Збереження…'
                : editing
                  ? 'Зберегти зміни'
                  : 'Зберегти продукт'}
            </button>
            <button
              type="button"
              className={styles.clearButton}
              disabled={pending}
              onClick={onCancel}
            >
              Скасувати
            </button>
            {(lookup.status === 'error' || lookup.status === 'denied') && (
              <button
                type="button"
                className={styles.retryButton}
                onClick={reloadSuppliers}
              >
                Оновити постачальників
              </button>
            )}
          </>
        )}
      </div>
    </form>
  );
}
