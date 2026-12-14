'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { peso } from '@/lib/format';
import { setSession, useDb, useSession, type Session } from '@/lib/store';
import { ROLE_LABEL, VEHICLES, VEHICLE_LABEL, type Db, type Service, type Vehicle } from '@/lib/types';

// ---------- Messages ----------

type Note = { text: string; bad: boolean } | null;
let note: Note = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const noteListeners = new Set<() => void>();
function setNote(n: Note) {
  note = n;
  noteListeners.forEach((l) => l());
}
export function notify(text: string, bad = false) {
  clearTimeout(timer);
  setNote({ text, bad });
  timer = setTimeout(() => setNote(null), bad ? 7000 : 4000);
}

export function Notes() {
  const n = useSyncExternalStore(
    (cb) => {
      noteListeners.add(cb);
      return () => noteListeners.delete(cb);
    },
    () => note,
    () => null,
  );
  return (
    <div className="notes" role="status">
      {n && <p className={n.bad ? 'note note-bad' : 'note'}>{n.text}</p>}
    </div>
  );
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

/** Runs an action and tells the user how it went. Returns false if it failed. */
export function act(fn: () => void, done?: string): boolean {
  try {
    fn();
    if (done) notify(done);
    return true;
  } catch (e) {
    notify(errorText(e), true);
    return false;
  }
}

// ---------- Page frame ----------

export const homeFor = (role: Session['role']) =>
  ({ owner: '/admin', cashier: '/cashier', washer: '/washer', customer: '/customer' })[role];

/** Returns the records and session, or null while loading or redirecting. */
export function useAuth(allowed: Session['role'][]): { db: Db; session: Session; name: string } | null {
  const db = useDb();
  const session = useSession();
  const router = useRouter();
  const person =
    db && session
      ? session.role === 'customer'
        ? db.customers.find((c) => c.id === session.id)
        : db.staff.find((s) => s.id === session.id && s.active && s.role === session.role)
      : undefined;
  const ok = !!session && !!person && allowed.includes(session.role);
  const ready = !!db && session !== undefined;
  const customerOnly = allowed.length === 1 && allowed[0] === 'customer';

  useEffect(() => {
    if (ready && !ok) router.replace(customerOnly ? '/' : '/staff');
  }, [ready, ok, customerOnly, router]);

  return ok && db ? { db, session, name: person.name } : null;
}

export function Frame({ db, session, name, children }: { db: Db; session: Session; name: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <>
      <header className="bar">
        <span className="brand">{db.shop.name}</span>
        {session.role === 'owner' && (
          <nav className="bar-nav" aria-label="Pages">
            <Link href="/admin">Reports</Link>
            <Link href="/cashier">Counter</Link>
          </nav>
        )}
        <span className="bar-who">
          {name}
          {session.role !== 'customer' && ` (${ROLE_LABEL[session.role]})`}
        </span>
        <button
          className="btn btn-bar"
          onClick={() => {
            const to = session.role === 'customer' ? '/' : '/staff';
            setSession(null);
            router.push(to);
          }}
        >
          Sign out
        </button>
      </header>
      <main className="page">{children}</main>
    </>
  );
}

export const Loading = () => <p className="loading">Loading records…</p>;

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { id: T; label: string; count?: number }[];
}) {
  return (
    <div className="tabs" role="group" aria-label="Sections">
      {items.map((t) => (
        <button key={t.id} aria-pressed={value === t.id} onClick={() => onChange(t.id)}>
          {t.label}
          {!!t.count && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={(e) => (e.preventDefault(), onClose())} aria-label={title}>
      <div className="dialog-head">
        <h2>{title}</h2>
        <button type="button" className="btn btn-quiet" onClick={onClose}>
          Close
        </button>
      </div>
      {children}
    </dialog>
  );
}

// ---------- Small pieces ----------

export const Plate = ({ children, big }: { children: string; big?: boolean }) => (
  <span className={big ? 'plate plate-big' : 'plate'}>{children}</span>
);

export const FormError = ({ children }: { children: string | null }) =>
  children ? (
    <p className="form-error" role="alert">
      {children}
    </p>
  ) : null;

/** Current time, refreshed every 20 seconds so "18 min" stays true. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
export const minutes = (from: number, to: number) => {
  const m = Math.max(0, Math.round((to - from) / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`;
};

/** Reads a peso field. Blank counts as zero; anything that is not a whole number becomes NaN. */
export const readPesos = (s: string) => (s.trim() === '' ? 0 : /^\d+$/.test(s.trim()) ? Number(s) : NaN);

export function VehiclePicker({ value, onChange, name }: { value: Vehicle; onChange: (v: Vehicle) => void; name: string }) {
  return (
    <fieldset className="segments">
      <legend>Vehicle type</legend>
      <div>
        {VEHICLES.map((v) => (
          <label key={v}>
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
            <span>{VEHICLE_LABEL[v]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ServicePicker({
  services,
  vehicle,
  value,
  onChange,
}: {
  services: Service[];
  vehicle: Vehicle;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const offered = services.filter((s) => s.active);
  const total = offered.filter((s) => value.includes(s.id)).reduce((t, s) => t + s.prices[vehicle], 0);
  return (
    <fieldset className="picker">
      <legend>Services</legend>
      {offered.map((s) => (
        <label key={s.id}>
          <input
            type="checkbox"
            checked={value.includes(s.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, s.id] : value.filter((x) => x !== s.id))}
          />
          <span>{s.name}</span>
          <b>{peso(s.prices[vehicle])}</b>
        </label>
      ))}
      <p className="picker-total">
        <span>Total</span>
        <b>{peso(total)}</b>
      </p>
    </fieldset>
  );
}
