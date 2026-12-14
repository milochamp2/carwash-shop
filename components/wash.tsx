'use client';
import { useState } from 'react';
import { fmtDateTime, fmtPhone, normalizePhone, peso } from '@/lib/format';
import * as L from '@/lib/logic';
import { change, deliverSms } from '@/lib/store';
import type { Db, Job, Reservation, Vehicle } from '@/lib/types';
import { act, Dialog, errorText, FormError, notify, Plate, readPesos, ServicePicker, VehiclePicker } from './ui';

export function finishWash(job: Job) {
  let smsId = '';
  if (act(() => void (smsId = change((d) => L.markDone(d, job.id)).id), `${job.plate} is done. Texting the customer.`))
    void deliverSms(smsId);
}

export function NewWashDialog({
  db,
  washerId,
  reservation,
  onClose,
}: {
  db: Db;
  washerId?: string;
  reservation?: Reservation;
  onClose: () => void;
}) {
  const booked = reservation && L.customerOf(db, reservation);
  const free = L.freeWashers(db);
  const [phone, setPhone] = useState(booked?.phone ?? '');
  const [name, setName] = useState(booked?.name ?? '');
  const [vehicle, setVehicle] = useState<Vehicle>(reservation?.vehicle ?? 'sedan');
  const [plate, setPlate] = useState(reservation?.plate ?? '');
  const [serviceIds, setServiceIds] = useState<string[]>(
    reservation?.serviceIds.filter((id) => db.services.some((s) => s.id === id && s.active)) ?? [],
  );
  const [washer, setWasher] = useState(washerId ?? free[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);

  const known = L.customerByPhone(db, phone);
  const visits = known ? db.jobs.filter((j) => j.customerId === known.id && j.status === 'done').length : 0;

  const typePhone = (v: string) => {
    setPhone(v);
    const c = L.customerByPhone(db, v);
    if (c && c.id !== known?.id) {
      setName(c.name);
      setVehicle(c.vehicle);
      setPlate(c.plate);
    }
  };

  return (
    <Dialog title={reservation ? 'Check in reservation' : 'New wash'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const job = change((d) =>
              L.createWash(d, {
                phone,
                name,
                vehicle,
                plate,
                serviceIds,
                washerId: washer || null,
                reservationId: reservation?.id,
              }),
            );
            notify(washer ? `${job.plate} is with ${L.staffName(db, washer)}.` : `${job.plate} is waiting for a washer.`);
            onClose();
          } catch (err) {
            setError(errorText(err));
          }
        }}
      >
        <label className="field">
          Cellphone number
          <input
            type="tel"
            autoComplete="off"
            placeholder="09XX XXX XXXX"
            value={phone}
            onChange={(e) => typePhone(e.target.value)}
            autoFocus
          />
          {known ? (
            <small className="good">
              Returning customer, {visits} {visits === 1 ? 'wash' : 'washes'} so far
            </small>
          ) : (
            normalizePhone(phone) && <small>New customer. Fill in their details below.</small>
          )}
        </label>
        <div className="two">
          <label className="field">
            Customer name
            <input value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            Plate number
            <input value={plate} maxLength={15} autoComplete="off" onChange={(e) => setPlate(e.target.value)} />
          </label>
        </div>
        <VehiclePicker name="wash-vehicle" value={vehicle} onChange={setVehicle} />
        <ServicePicker services={db.services} vehicle={vehicle} value={serviceIds} onChange={setServiceIds} />
        <label className="field">
          Washer
          <select value={washer} onChange={(e) => setWasher(e.target.value)}>
            {free.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
            <option value="">Wait for a free washer</option>
          </select>
        </label>
        <FormError>{error}</FormError>
        <button className="btn btn-main">{washer ? 'Start wash' : 'Add to waiting list'}</button>
      </form>
    </Dialog>
  );
}

export function PayDialog({ db, job, cashier, onClose }: { db: Db; job: Job; cashier: string; onClose: () => void }) {
  const [cash, setCash] = useState('');
  const [tip, setTip] = useState('');
  const [error, setError] = useState<string | null>(null);
  const tipN = readPesos(tip);
  const cashN = readPesos(cash);
  const due = job.total + (tipN || 0);
  const change_ = cashN - due;

  return (
    <Dialog title="Take payment" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            change((d) => L.recordPayment(d, job.id, { cash: cashN, tip: tipN, cashier }));
            notify(`Payment recorded for ${job.plate}.`);
            onClose();
          } catch (err) {
            setError(errorText(err));
          }
        }}
      >
        <p className="pay-who">
          <Plate>{job.plate}</Plate> {L.customerOf(db, job).name}
        </p>
        <ul className="lines">
          {job.lines.map((l) => (
            <li key={l.serviceId}>
              <span>{l.name}</span>
              <b>{peso(l.price)}</b>
            </li>
          ))}
        </ul>
        {job.washerId ? (
          <label className="field">
            Tip for {L.staffName(db, job.washerId)} (optional)
            <input inputMode="numeric" value={tip} placeholder="0" onChange={(e) => (setTip(e.target.value), setError(null))} />
            <small>Recorded apart from sales. Only {L.staffName(db, job.washerId)} can confirm receiving it.</small>
          </label>
        ) : (
          <p className="hint">You can add a tip once a washer is assigned.</p>
        )}
        <p className="due">
          <span>Amount to collect</span>
          <b>{peso(due)}</b>
        </p>
        <label className="field">
          Cash received
          <input inputMode="numeric" value={cash} onChange={(e) => (setCash(e.target.value), setError(null))} autoFocus />
        </label>
        {cash && change_ >= 0 && (
          <p className="due due-change">
            <span>Change</span>
            <b>{peso(change_)}</b>
          </p>
        )}
        <FormError>{error}</FormError>
        <button className="btn btn-main">Record payment</button>
      </form>
    </Dialog>
  );
}

export function TipDialog({ db, job, cashier, onClose }: { db: Db; job: Job; cashier: string; onClose: () => void }) {
  const [tip, setTip] = useState('');
  const [error, setError] = useState<string | null>(null);
  const washer = L.staffName(db, job.washerId);
  return (
    <Dialog title={`Add a tip for ${washer}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            change((d) => L.addTip(d, job.id, readPesos(tip), cashier));
            notify(`Tip recorded for ${washer}.`);
            onClose();
          } catch (err) {
            setError(errorText(err));
          }
        }}
      >
        <p className="pay-who">
          <Plate>{job.plate}</Plate> {L.customerOf(db, job).name}
        </p>
        <label className="field">
          Tip amount
          <input inputMode="numeric" value={tip} onChange={(e) => setTip(e.target.value)} autoFocus />
        </label>
        <FormError>{error}</FormError>
        <button className="btn btn-main">Record tip</button>
      </form>
    </Dialog>
  );
}

const SMS_LABEL = { sending: 'Sending', simulated: 'Simulated', sent: 'Sent', failed: 'Not sent' };

export function SmsLog({ db }: { db: Db }) {
  const rows = [...db.sms].reverse().slice(0, 50);
  if (!rows.length) return <p className="empty">No texts yet. One goes out each time a wash is marked done.</p>;
  return (
    <ul className="sms">
      {rows.map((s) => (
        <li key={s.id}>
          <p className="sms-body">{s.body}</p>
          <p className="sms-meta">
            <span>To {fmtPhone(s.to)}</span>
            <span>{fmtDateTime(s.at)}</span>
            <span className={`tag tag-${s.status}`}>{SMS_LABEL[s.status]}</span>
            {(s.status === 'failed' || s.status === 'sending') && (
              <button className="btn btn-small" onClick={() => void deliverSms(s.id)}>
                Send again
              </button>
            )}
          </p>
          {s.error && <p className="form-error">{s.error}</p>}
        </li>
      ))}
    </ul>
  );
}
