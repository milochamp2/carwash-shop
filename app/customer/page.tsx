'use client';
import Link from 'next/link';
import { useState } from 'react';
import {
  act,
  errorText,
  FormError,
  Frame,
  Loading,
  minutes,
  notify,
  Plate,
  ServicePicker,
  useAuth,
  useNow,
  VehiclePicker,
} from '@/components/ui';
import { addDays, dayKey, fmtDateTime, fmtDay, fmtHour, fmtTime, peso } from '@/lib/format';
import * as L from '@/lib/logic';
import { change } from '@/lib/store';
import type { Customer, Db, Job } from '@/lib/types';

export default function CustomerHome() {
  const auth = useAuth(['customer']);
  const now = useNow();
  if (!auth) return <Loading />;
  const { db, session } = auth;
  const me = db.customers.find((c) => c.id === session.id)!;
  const jobs = db.jobs
    .filter((j) => j.customerId === me.id && j.status !== 'cancelled')
    .sort((a, b) => b.createdAt - a.createdAt);
  const isCurrent = (j: Job) => j.status !== 'done' || !j.payment;
  const current = jobs.filter(isCurrent);
  const past = jobs.filter((j) => !isCurrent(j));
  const booked = db.reservations
    .filter((r) => r.customerId === me.id && r.status === 'booked' && r.date >= dayKey(now))
    .sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour);

  const tipNote = (j: Job) => {
    const tips = L.tipsFor(db, j.id);
    if (!tips.length) return null;
    const amount = peso(tips.reduce((s, t) => s + t.amount, 0));
    const who = L.staffName(db, j.washerId);
    return tips.every((t) => t.receivedAt) ? `${who} received your ${amount} tip` : `${amount} tip set aside for ${who}`;
  };

  return (
    <Frame {...auth}>
      <div className="customer">
        <div>
          {current.map((j) => (
            <section key={j.id} className="bays bays-one" aria-label="Your car">
              <article className="bay">
                <h1>
                  {j.status === 'waiting' && 'Your car is next in line'}
                  {j.status === 'ongoing' && 'Your car is being washed'}
                  {j.status === 'done' && 'Your car is ready'}
                </h1>
                <Plate big>{j.plate}</Plate>
                <p>
                  {j.status === 'ongoing' &&
                    `${L.staffName(db, j.washerId)} started ${minutes(j.startedAt!, now)} ago. We’ll text you when it’s done.`}
                  {j.status === 'waiting' && 'We’ll start as soon as a washer is free.'}
                  {j.status === 'done' && `Finished at ${fmtTime(j.doneAt!)} by ${L.staffName(db, j.washerId)}.`}
                  <br />
                  {j.payment ? 'Paid. Thank you!' : `Please pay ${peso(j.total)} at the counter.`}
                </p>
              </article>
            </section>
          ))}

          {booked.length > 0 && (
            <section>
              <h2>Your reservations</h2>
              <ul className="rows">
                {booked.map((r) => (
                  <li key={r.id}>
                    <span className="grow">
                      <b>
                        {fmtDay(r.date)}, {fmtHour(r.hour)}
                      </b>
                      <br />
                      <span className="soft">
                        {r.serviceIds.map((id) => db.services.find((s) => s.id === id)?.name).join(', ')}
                      </span>
                    </span>
                    <Plate>{r.plate}</Plate>
                    <button
                      className="btn btn-quiet"
                      onClick={() => {
                        if (confirm('Cancel this reservation?'))
                          act(() => change((d) => L.cancelReservation(d, r.id)), 'Reservation cancelled.');
                      }}
                    >
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h2>Past washes</h2>
            {past.length ? (
              <ul className="rows">
                {past.slice(0, 10).map((j) => (
                  <li key={j.id}>
                    <span className="grow">
                      <b>{fmtDateTime(j.createdAt)}</b>
                      <br />
                      <span className="soft">
                        {j.lines.map((l) => l.name).join(', ')}
                        {tipNote(j) && (
                          <>
                            <br />
                            {tipNote(j)}
                          </>
                        )}
                      </span>
                    </span>
                    <span>{peso(j.total)}</span>
                    <Link href={`/receipt/${j.id}`}>Receipt</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">Your paid washes and receipts will be listed here.</p>
            )}
          </section>
        </div>

        <ReserveForm db={db} me={me} now={now} />
      </div>
    </Frame>
  );
}

function ReserveForm({ db, me, now }: { db: Db; me: Customer; now: number }) {
  const today = dayKey(now);
  const [date, setDate] = useState(() => (L.slots(db, today, now).some((s) => !s.past) ? today : addDays(today, 1)));
  const [hour, setHour] = useState<number | null>(null);
  const [vehicle, setVehicle] = useState(me.vehicle);
  const [plate, setPlate] = useState(me.plate);
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const times = L.slots(db, date, now);

  return (
    <section className="panel">
      <h2>Reserve a wash</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            if (hour === null) throw new Error('Choose a time.');
            change((d) => L.reserve(d, { customerId: me.id, date, hour, vehicle, plate, serviceIds }));
            notify(`Reserved for ${fmtDay(date)}, ${fmtHour(hour)}.`);
            setHour(null);
            setServiceIds([]);
            setError(null);
          } catch (err) {
            setError(errorText(err));
          }
        }}
      >
        <label className="field">
          Day
          <select
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setHour(null);
            }}
          >
            {Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((d, i) => (
              <option key={d} value={d}>
                {i === 0 ? `Today, ${fmtDay(d)}` : fmtDay(d)}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="segments times">
          <legend>Time</legend>
          <div>
            {times.map((s) => {
              const off = s.past || !s.left;
              return (
                <label key={s.hour}>
                  <input
                    type="radio"
                    name="hour"
                    disabled={off}
                    checked={hour === s.hour}
                    onChange={() => setHour(s.hour)}
                  />
                  <span>
                    {fmtHour(s.hour)}
                    <small>{s.past ? 'Passed' : s.left ? `${s.left} left` : 'Full'}</small>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <VehiclePicker name="reserve-vehicle" value={vehicle} onChange={setVehicle} />
        <label className="field">
          Plate number
          <input value={plate} maxLength={15} onChange={(e) => setPlate(e.target.value)} />
        </label>
        <ServicePicker services={db.services} vehicle={vehicle} value={serviceIds} onChange={setServiceIds} />
        <FormError>{error}</FormError>
        <button className="btn btn-main">Reserve</button>
      </form>
    </section>
  );
}
