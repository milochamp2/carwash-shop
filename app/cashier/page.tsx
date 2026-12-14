'use client';
import Link from 'next/link';
import { useState } from 'react';
import { act, Frame, Loading, minutes, Plate, Tabs, useAuth, useNow } from '@/components/ui';
import { finishWash, NewWashDialog, PayDialog, SmsLog, TipDialog } from '@/components/wash';
import { dayKey, fmtDay, fmtHour, fmtPhone, peso } from '@/lib/format';
import * as L from '@/lib/logic';
import { change } from '@/lib/store';
import { VEHICLE_LABEL, type Job } from '@/lib/types';

type Open =
  | { kind: 'new'; washerId?: string; reservationId?: string }
  | { kind: 'pay' | 'tip'; jobId: string }
  | null;

const STATUS = { waiting: 'Waiting', ongoing: 'Ongoing', done: 'Done', cancelled: 'Cancelled' };

export default function Counter() {
  const auth = useAuth(['cashier', 'owner']);
  const now = useNow();
  const [tab, setTab] = useState<'floor' | 'reservations' | 'sms'>('floor');
  const [open, setOpen] = useState<Open>(null);
  if (!auth) return <Loading />;
  const { db, name } = auth;

  const today = dayKey(now);
  const waiting = db.jobs.filter((j) => j.status === 'waiting');
  const free = L.freeWashers(db);
  const cars = db.jobs
    .filter((j) => j.status !== 'cancelled' && (dayKey(j.createdAt) === today || !j.payment || j.status !== 'done'))
    .sort((a, b) => b.createdAt - a.createdAt);
  const booked = db.reservations
    .filter((r) => r.status === 'booked')
    .sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour);
  const owed = L.activeWashers(db)
    .map((w) => ({
      name: w.name,
      amount: db.tips.filter((t) => t.washerId === w.id && !t.receivedAt).reduce((s, t) => s + t.amount, 0),
    }))
    .filter((w) => w.amount > 0);

  const cancel = (j: Job) => {
    if (confirm(`Cancel the wash for ${j.plate}?`))
      act(() => change((d) => L.cancelWash(d, j.id)), `The wash for ${j.plate} is cancelled.`);
  };
  const openJob = open && 'jobId' in open ? db.jobs.find((j) => j.id === open.jobId) : undefined;

  return (
    <Frame {...auth}>
      <div className="page-head">
        <h1>Counter</h1>
        <button className="btn btn-main" onClick={() => setOpen({ kind: 'new' })}>
          New wash
        </button>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'floor', label: 'Floor' },
          { id: 'reservations', label: 'Reservations', count: booked.length },
          { id: 'sms', label: 'Text messages', count: db.sms.filter((s) => s.status === 'failed').length },
        ]}
      />

      {tab === 'floor' && (
        <>
          <section className="bays" aria-label="Wash bays">
            {L.activeWashers(db).map((w) => {
              const job = L.currentJob(db, w.id);
              return (
                <article key={w.id} className={job ? 'bay' : 'bay bay-free'}>
                  <h2>{w.name}</h2>
                  {job ? (
                    <>
                      <Plate big>{job.plate}</Plate>
                      <p>
                        {VEHICLE_LABEL[job.vehicle]}, {minutes(job.startedAt!, now)}
                        <br />
                        {job.lines.map((l) => l.name).join(', ')}
                      </p>
                      <div className="bay-actions">
                        <button className="btn btn-sign" onClick={() => finishWash(job)}>
                          Mark as done
                        </button>
                        {!job.payment && !L.tipsFor(db, job.id).length && (
                          <button className="btn btn-onroad" onClick={() => cancel(job)}>
                            Cancel
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <p>Free</p>
                      <div className="bay-actions">
                        <button className="btn btn-onroad" onClick={() => setOpen({ kind: 'new', washerId: w.id })}>
                          Assign a car
                        </button>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </section>

          {waiting.length > 0 && (
            <section>
              <h2>Waiting for a washer</h2>
              <ul className="rows">
                {waiting.map((j) => (
                  <li key={j.id}>
                    <Plate>{j.plate}</Plate>
                    <span className="grow">
                      {L.customerOf(db, j).name}, waiting {minutes(j.createdAt, now)}
                    </span>
                    {free.length ? (
                      free.map((w) => (
                        <button
                          key={w.id}
                          className="btn btn-small"
                          onClick={() =>
                            act(() => change((d) => L.assignWasher(d, j.id, w.id)), `${j.plate} is with ${w.name}.`)
                          }
                        >
                          Give to {w.name}
                        </button>
                      ))
                    ) : (
                      <span className="soft">All washers are busy</span>
                    )}
                    {!j.payment && (
                      <button className="btn btn-quiet" onClick={() => cancel(j)}>
                        Cancel
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {owed.length > 0 && (
            <section className="owed">
              <h2>Tips to hand over</h2>
              <p>
                {owed.map((w) => `${w.name} ${peso(w.amount)}`).join(', ')}. Each washer confirms on their own screen.
              </p>
            </section>
          )}

          <section>
            <h2>Today’s cars</h2>
            {cars.length ? (
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Car</th>
                      <th>Customer</th>
                      <th>Services</th>
                      <th>Washer</th>
                      <th>Status</th>
                      <th className="num">Total</th>
                      <th className="num">Tip</th>
                      <th>Payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cars.map((j) => {
                      const c = L.customerOf(db, j);
                      const tip = L.tipsFor(db, j.id).reduce((s, t) => s + t.amount, 0);
                      return (
                        <tr key={j.id}>
                          <td>
                            <Plate>{j.plate}</Plate>
                          </td>
                          <td>
                            {c.name}
                            <br />
                            <span className="soft">{fmtPhone(c.phone)}</span>
                          </td>
                          <td>{j.lines.map((l) => l.name).join(', ')}</td>
                          <td>{L.staffName(db, j.washerId)}</td>
                          <td>
                            <span className={`tag tag-${j.status}`}>{STATUS[j.status]}</span>
                          </td>
                          <td className="num">{peso(j.total)}</td>
                          <td className="num">{tip ? peso(tip) : ''}</td>
                          <td>
                            <div className="cell-actions">
                              {j.payment ? (
                                <>
                                  <Link href={`/receipt/${j.id}`}>{j.payment.receiptNo}</Link>
                                  {j.washerId && (
                                    <button
                                      className="btn btn-small"
                                      onClick={() => setOpen({ kind: 'tip', jobId: j.id })}
                                    >
                                      Add tip
                                    </button>
                                  )}
                                </>
                              ) : (
                                <button
                                  className="btn btn-small btn-pay"
                                  onClick={() => setOpen({ kind: 'pay', jobId: j.id })}
                                >
                                  Take payment
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty">No cars yet today. Choose New wash when the first one pulls in.</p>
            )}
          </section>
        </>
      )}

      {tab === 'reservations' &&
        (booked.length ? (
          <ul className="rows">
            {booked.map((r) => {
              const c = L.customerOf(db, r);
              return (
                <li key={r.id}>
                  <b className="when">
                    {r.date === today ? 'Today' : fmtDay(r.date)}, {fmtHour(r.hour)}
                  </b>
                  <Plate>{r.plate}</Plate>
                  <span className="grow">
                    {c.name}, {fmtPhone(c.phone)}
                    <br />
                    <span className="soft">
                      {r.serviceIds.map((id) => db.services.find((s) => s.id === id)?.name).join(', ')}
                    </span>
                  </span>
                  <button
                    className="btn btn-small btn-pay"
                    onClick={() => setOpen({ kind: 'new', reservationId: r.id })}
                  >
                    Check in
                  </button>
                  <button
                    className="btn btn-quiet"
                    onClick={() => {
                      if (confirm(`Cancel the reservation for ${r.plate}?`))
                        act(() => change((d) => L.cancelReservation(d, r.id)), 'Reservation cancelled.');
                    }}
                  >
                    Cancel
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty">No reservations. Returning customers can book from the home page with their number.</p>
        ))}

      {tab === 'sms' && <SmsLog db={db} />}

      {open?.kind === 'new' && (
        <NewWashDialog
          db={db}
          washerId={open.washerId}
          reservation={db.reservations.find((r) => r.id === open.reservationId)}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'pay' && openJob && (
        <PayDialog db={db} job={openJob} cashier={name} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'tip' && openJob && (
        <TipDialog db={db} job={openJob} cashier={name} onClose={() => setOpen(null)} />
      )}
    </Frame>
  );
}
