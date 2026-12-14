'use client';
// Records are kept in this browser's localStorage. To move to a shared database
// later, this is the file to replace; the rules in lib/logic.ts can stay as they are.
import { useSyncExternalStore } from 'react';
import { sampleDb } from './seed';
import type { Db, Role } from './types';

const KEY = 'carwash-v1';
const SESSION = 'carwash-session';
const CODE = 'carwash-sms-code';

export type Session = { role: Role | 'customer'; id: string };

let raw: string | null = null;
let db: Db | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function persist(next: Db): Db {
  const text = JSON.stringify(next);
  try {
    localStorage.setItem(KEY, text);
  } catch {
    throw new Error('This browser could not save the record. Free up storage or leave private browsing.');
  }
  raw = text;
  db = next;
  return next;
}

function load(): Db {
  const stored = localStorage.getItem(KEY);
  if (db && stored && stored === raw) return db;
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as Db;
      if (parsed.version === 1) {
        raw = stored;
        return (db = parsed);
      }
    } catch {
      // Unreadable data falls through to fresh sample records.
    }
  }
  return persist(sampleDb());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  // Fires when another tab changes the records, so every open screen stays live.
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
}

/** Null only while the page is first loading. */
export const useDb = (): Db | null => useSyncExternalStore(subscribe, load, () => null);

/** Applies a rule from lib/logic.ts. Nothing is saved if the rule throws. */
export function change<T>(fn: (draft: Db) => T): T {
  const draft = structuredClone(load());
  const result = fn(draft);
  persist(draft);
  emit();
  return result;
}

export function replaceDb(next: Db) {
  persist(next);
  emit();
}

// The session is per tab, so one browser can show the cashier in one tab and the
// customer in another.
const readSession = () => sessionStorage.getItem(SESSION);

/** Undefined while loading, null when signed out. */
export function useSession(): Session | null | undefined {
  const s = useSyncExternalStore<string | null | undefined>(subscribe, readSession, () => undefined);
  return s ? (JSON.parse(s) as Session) : (s as null | undefined);
}

export function setSession(s: Session | null) {
  if (s) sessionStorage.setItem(SESSION, JSON.stringify(s));
  else sessionStorage.removeItem(SESSION);
  emit();
}

export const getSmsCode = () => localStorage.getItem(CODE) ?? '';
export const setSmsCode = (code: string) => localStorage.setItem(CODE, code);

export async function deliverSms(smsId: string) {
  const d = load();
  const sms = d.sms.find((s) => s.id === smsId);
  const job = d.jobs.find((j) => j.id === sms?.jobId);
  const customer = d.customers.find((c) => c.id === job?.customerId);
  if (!sms || !job || !customer) return;

  let status: 'sent' | 'simulated' | 'failed' = 'failed';
  let error: string | null = null;
  try {
    const res = await fetch('/api/sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sms-code': encodeURIComponent(getSmsCode()) },
      body: JSON.stringify({
        to: sms.to,
        shop: d.shop.name,
        name: customer.name,
        plate: job.plate,
        balance: job.payment ? 0 : job.total,
      }),
    });
    const data = (await res.json()) as { status?: 'sent' | 'simulated'; error?: string };
    if (res.ok && data.status) status = data.status;
    else error = data.error ?? 'The SMS service did not accept the message.';
  } catch {
    error = 'No internet connection, or the SMS service is not responding.';
  }
  change((draft) => {
    const row = draft.sms.find((s) => s.id === smsId);
    if (row) Object.assign(row, { status, error });
  });
}
