'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FormError, ServicePicker, VehiclePicker } from '@/components/ui';
import { fmtHour, normalizePhone } from '@/lib/format';
import { customerByPhone } from '@/lib/logic';
import { emptyDb } from '@/lib/seed';
import { setSession, useDb } from '@/lib/store';
import type { Vehicle } from '@/lib/types';

const defaults = emptyDb();

export default function Home() {
  const db = useDb();
  const { shop, services } = db ?? defaults;
  const router = useRouter();
  const [vehicle, setVehicle] = useState<Vehicle>('sedan');
  const [picked, setPicked] = useState<string[]>(['body']);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="home">
      <header className="home-bar">
        <span className="brand">{shop.name}</span>
        <Link href="/staff">Staff sign-in</Link>
      </header>
      <main className="home-main">
        <section className="pitch">
          <h1>Leave the car. We’ll text you when it’s clean.</h1>
          <p>
            Open {fmtHour(shop.openHour)} to {fmtHour(shop.closeHour)}
            {shop.address && `, ${shop.address}`}. Washed here before? Use your number to check on your car or reserve
            your next wash.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!db) return;
              if (!normalizePhone(phone)) return setError('Enter an 11-digit cellphone number that starts with 09.');
              const c = customerByPhone(db, phone);
              if (!c)
                return setError('We have no record of that number yet. The cashier will add it on your first visit.');
              setSession({ role: 'customer', id: c.id });
              router.push('/customer');
            }}
          >
            <label className="field">
              Your cellphone number
              <input
                type="tel"
                autoComplete="tel"
                placeholder="09XX XXX XXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
            <button className="btn btn-sign">See my car</button>
            <FormError>{error}</FormError>
          </form>
          {db?.customers.some((c) => c.phone === '09000000001') && (
            <p className="sample">
              Trying the demo? Use{' '}
              <button type="button" onClick={() => setPhone('0900 000 0001')}>
                0900 000 0001
              </button>
            </p>
          )}
        </section>
        <section className="board" aria-labelledby="prices">
          <h2 id="prices">Price list</h2>
          <VehiclePicker name="home-vehicle" value={vehicle} onChange={setVehicle} />
          <ServicePicker services={services} vehicle={vehicle} value={picked} onChange={setPicked} />
          <p className="board-foot">Cash only, paid at the counter. Tips go to the washer who cleaned your car.</p>
        </section>
      </main>
    </div>
  );
}
