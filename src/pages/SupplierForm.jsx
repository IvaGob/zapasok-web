import { useEffect, useRef, useState } from 'react';
import { validateSupplierDraft } from '../api/supplierAdminEndpoints.js';
import styles from './SuppliersAdminPage.module.css';

const fields = [
  { name: 'name', label: 'Назва постачальника' },
  { name: 'phone', label: 'Телефон' },
  { name: 'deliveryDays', label: 'Термін доставки (днів)', min: 1, step: 1 },
  {
    name: 'deliveryNote',
    label: 'Примітка (необов’язково)',
    optional: true,
  },
];

function readDraft(form) {
  const values = new globalThis.FormData(form);
  const deliveryDays = values.get('deliveryDays');
  const deliveryNote = values.get('deliveryNote');
  const draft = {
    name: values.get('name'),
    phone: values.get('phone'),
    deliveryDays: deliveryDays ? Number(deliveryDays) : NaN,
  };
  if (deliveryNote !== '') draft.deliveryNote = deliveryNote;
  return draft;
}

export default function SupplierForm({
  endpoints,
  supplier,
  onCancel,
  onCreated,
  onUpdated,
  onCheckCatalog,
}) {
  const editing = supplier != null;
  const initialValues = editing
    ? {
        name: supplier.name,
        phone: supplier.phone,
        deliveryDays: supplier.deliveryDays,
        deliveryNote: supplier.deliveryNote ?? '',
      }
    : {};
  const [fieldErrors, setFieldErrors] = useState({});
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const locked = useRef(false);
  const heading = useRef(null);

  useEffect(() => {
    heading.current.focus();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (locked.current || uncertain) return;
    const draft = readDraft(event.currentTarget);
    const errors = validateSupplierDraft(draft);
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
      const trimmed = {
        ...draft,
        name: draft.name.trim(),
        phone: draft.phone.trim(),
      };
      if (editing) {
        await endpoints.updateSupplier(supplier.id, trimmed);
      } else {
        await endpoints.createSupplier(trimmed);
      }
      confirmed = true;
    } catch (error) {
      if (error?.beforeDispatch) {
        setMessage('Не вдалося підготувати запит. Спробуйте ще раз.');
      } else if (error?.status === 422) {
        setFieldErrors(error.fieldErrors ?? {});
        setMessage('Перевірте дані постачальника та повторіть збереження.');
      } else if (editing && error?.status === 404) {
        setUncertain(true);
        setMessage(
          'Не вдалося зберегти зміни: постачальник міг застаріти або більше недоступний. Перевірте каталог перед новою спробою.',
        );
      } else if (error?.status === 403) {
        setMessage('Доступ заборонено або не вдалося підтвердити запит.');
      } else if (error?.status === 400 || error?.status === 415) {
        setMessage('Сервіс відхилив запит. Перевірте дані постачальника.');
      } else if (error?.status !== 401) {
        setUncertain(true);
        setMessage(
          editing
            ? 'Постачальник міг бути оновлений. Перевірте каталог перед новою спробою.'
            : 'Постачальник міг бути створений. Перевірте каталог перед новою спробою.',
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

  return (
    <form className={styles.supplierForm} onSubmit={submit} noValidate>
      <h2 ref={heading} tabIndex={-1}>
        {editing ? 'Редагувати постачальника' : 'Новий постачальник'}
      </h2>
      <fieldset
        className={styles.formFields}
        disabled={pending || uncertain}
        aria-label="Дані постачальника"
      >
        {fields.map(({ name, label, min, step, optional }) => {
          const id = `${editing ? 'edit' : 'new'}-supplier-${name}`;
          const error = fieldErrors[name];
          return (
            <div className={styles.supplierField} key={name}>
              <label htmlFor={id}>{label}</label>
              <input
                id={id}
                name={name}
                defaultValue={initialValues[name]}
                required={!optional}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                type={min === undefined ? 'text' : 'number'}
                min={min}
                step={step}
              />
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
              disabled={pending}
            >
              {pending
                ? 'Збереження…'
                : editing
                  ? 'Зберегти зміни'
                  : 'Зберегти постачальника'}
            </button>
            <button
              type="button"
              className={styles.clearButton}
              disabled={pending}
              onClick={onCancel}
            >
              Скасувати
            </button>
          </>
        )}
      </div>
    </form>
  );
}
