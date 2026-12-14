'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { errorText, FormError, homeFor, Loading } from '@/components/ui';
import { checkPin } from '@/lib/logic';
import { SAMPLE_PINS } from '@/lib/seed';
import { setSession, useDb } from '@/lib/store';
import { ROLE_LABEL, type Role } from '@/lib/types';

const ROLES: Role[] = ['cashier', 'washer', 'owner'];

export default function StaffSignIn() {
  const db = useDb();
  const router = useRouter();
  const [id, setId] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!db) return <Loading />;
  const staff = db.staff.filter((s) => s.active);
  const chosen = staff.find((s) => s.id === id);

  return (
    <main className="signin">
      <Link href="/">Back to {db.shop.name}</Link>
      <h1>Who’s working?</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!chosen) return setError('Choose your name first.');
          try {
            const s = checkPin(db, chosen.id, pin);
            setSession({ role: s.role, id: s.id });
            router.push(homeFor(s.role));
          } catch (err) {
            setError(errorText(err));
            setPin('');
          }
        }}
      >
        {ROLES.map((role) => (
          <fieldset key={role} className="segments">
            <legend>{ROLE_LABEL[role]}</legend>
            <div>
              {staff
                .filter((s) => s.role === role)
                .map((s) => (
                  <label key={s.id}>
                    <input
                      type="radio"
                      name="staff"
                      checked={id === s.id}
                      onChange={() => {
                        setId(s.id);
                        setPin('');
                        setError(null);
                      }}
                    />
                    <span>{s.name}</span>
                  </label>
                ))}
            </div>
          </fieldset>
        ))}
        <label className="field">
          PIN
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          {chosen && SAMPLE_PINS[chosen.id] === chosen.pin && (
            <small>
              Demo PIN for {chosen.name}: {chosen.pin}
            </small>
          )}
        </label>
        <FormError>{error}</FormError>
        <button className="btn btn-main">Sign in</button>
      </form>
    </main>
  );
}
