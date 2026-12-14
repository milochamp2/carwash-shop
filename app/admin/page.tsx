'use client';
import Link from 'next/link';
import { useState } from 'react';
import { act, errorText, FormError, Frame, Loading, notify, Plate, readPesos, Tabs, useAuth } from '@/components/ui';
import { SmsLog } from '@/components/wash';
import { addDays, dayKey, fmtDay, fmtHour, fmtPhone, fmtTime, peso, toCsv } from '@/lib/format';
import * as L from '@/lib/logic';
import { emptyDb, sampleDb } from '@/lib/seed';
import { change, getSmsCode, replaceDb, setSmsCode } from '@/lib/store';
import { ROLE_LABEL, VEHICLES, VEHICLE_LABEL, type Db, type Role, type Service, type Staff } from '@/lib/types';

type Tab = 'reports' | 'services' | 'staff' | 'sms' | 'shop';

export default function Admin() {
  const auth = useAuth(['owner']);
  const [tab, setTab] = useState<Tab>('reports');
  if (!auth) return <Loading />;
  const { db } = auth;
  return (
    <Frame {...auth}>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'reports', label: 'Reports' },
          { id: 'services', label: 'Services and prices' },
          { id: 'staff', label: 'Staff' },
          { id: 'sms', label: 'SMS', count: db.sms.filter((s) => s.status === 'failed').length },
          { id: 'shop', label: 'Shop' },
        ]}
      />
      {tab === 'reports' && <Reports db={db} />}
      {tab === 'services' && <Services db={db} />}
      {tab === 'staff' && <StaffList db={db} />}
      {tab === 'sms' && <SmsSettings db={db} />}
      {tab === 'shop' && <Shop db={db} />}
    </Frame>
  );
}

// ---------- Reports ----------

function Reports({ db }: { db: Db }) {
  const today = dayKey(Date.now());
  const [date, setDate] = useState(today);
  const r = L.dailyReport(db, date);
  const owing = L.unpaid(db);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(date, i - 6);
    return { date: d, sales: L.dailyReport(db, d).sales };
  });

  const download = () => {
    const rows: (string | number)[][] = [
      ['Receipt', 'Time', 'Plate', 'Customer', 'Cellphone', 'Services', 'Washer', 'Cashier', 'Sales (PHP)'],
      ...r.paid.map((j) => {
        const c = L.customerOf(db, j);
        return [
          j.payment!.receiptNo,
          fmtTime(j.payment!.paidAt),
          j.plate,
          c.name,
          c.phone,
          j.lines.map((l) => l.name).join(', '),
          L.staffName(db, j.washerId),
          j.payment!.cashier,
          j.payment!.amount,
        ];
      }),
      ['Total sales', '', '', '', '', '', '', '', r.sales],
      [],
      ['Washer', 'Cars done', 'Value of washes (PHP)', 'Average minutes', 'Tips (PHP)', 'Tips not yet received (PHP)'],
      ...r.washers.map((w) => [w.name, w.cars, w.value, w.avgMinutes ?? '', w.tips, w.tipsPending]),
    ];
    // The leading mark makes Excel read names with ñ correctly.
    const url = URL.createObjectURL(new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `daily-report-${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="report">
      <div className="page-head">
        <h1>{date === today ? 'Today' : fmtDay(date)}</h1>
        <div className="head-tools no-print">
          <label className="field field-inline">
            Day
            <input type="date" max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          <button className="btn" onClick={download}>
            Download CSV
          </button>
          <button className="btn" onClick={() => window.print()}>
            Print
          </button>
        </div>
      </div>

      <dl className="ledger">
        <div className="ledger-main">
          <dt>Sales</dt>
          <dd>{peso(r.sales)}</dd>
        </div>
        <div>
          <dt>Cars finished</dt>
          <dd>{r.cars}</dd>
        </div>
        <div>
          <dt>Tips, not part of sales</dt>
          <dd>{peso(r.tips)}</dd>
        </div>
        <div className={r.tipsPending ? 'ledger-flag' : ''}>
          <dt>Tips washers have not confirmed</dt>
          <dd>{peso(r.tipsPending)}</dd>
        </div>
      </dl>
      {owing.length > 0 && (
        <p className="hint">
          {owing.length} {owing.length === 1 ? 'car has' : 'cars have'} not paid yet, worth{' '}
          {peso(owing.reduce((s, j) => s + j.total, 0))}: {owing.map((j) => j.plate).join(', ')}.
        </p>
      )}

      <div className="report-grid">
        <section>
          <h2>Sales, 7 days to {fmtDay(date)}</h2>
          <SalesChart data={week} selected={date} onPick={setDate} />
        </section>
        <section>
          <h2>Washers</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="num">Cars</th>
                  <th className="num">Average time</th>
                  <th className="num">Value of washes</th>
                  <th className="num">Tips</th>
                  <th className="num">Not confirmed</th>
                </tr>
              </thead>
              <tbody>
                {r.washers.map((w) => (
                  <tr key={w.id}>
                    <td>{w.name}</td>
                    <td className="num">{w.cars}</td>
                    <td className="num">{w.avgMinutes === null ? '' : `${w.avgMinutes} min`}</td>
                    <td className="num">{peso(w.value)}</td>
                    <td className="num">{peso(w.tips)}</td>
                    <td className="num">{w.tipsPending ? <strong className="bad">{peso(w.tipsPending)}</strong> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section>
        <h2>Payments</h2>
        {r.paid.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Time</th>
                  <th>Car</th>
                  <th>Customer</th>
                  <th>Services</th>
                  <th>Washer</th>
                  <th>Cashier</th>
                  <th className="num">Sales</th>
                </tr>
              </thead>
              <tbody>
                {r.paid.map((j) => (
                  <tr key={j.id}>
                    <td>
                      <Link href={`/receipt/${j.id}`}>{j.payment!.receiptNo}</Link>
                    </td>
                    <td>{fmtTime(j.payment!.paidAt)}</td>
                    <td>
                      <Plate>{j.plate}</Plate>
                    </td>
                    <td>
                      {L.customerOf(db, j).name}
                      <br />
                      <span className="soft">{fmtPhone(L.customerOf(db, j).phone)}</span>
                    </td>
                    <td>{j.lines.map((l) => l.name).join(', ')}</td>
                    <td>{L.staffName(db, j.washerId)}</td>
                    <td>{j.payment!.cashier}</td>
                    <td className="num">{peso(j.payment!.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">No payments were recorded on this day.</p>
        )}
      </section>
    </div>
  );
}

function SalesChart({
  data,
  selected,
  onPick,
}: {
  data: { date: string; sales: number }[];
  selected: string;
  onPick: (d: string) => void;
}) {
  const max = Math.max(...data.map((d) => d.sales), 1);
  return (
    <div className="chart">
      {data.map((d) => (
        <button
          key={d.date}
          onClick={() => onPick(d.date)}
          aria-label={`${fmtDay(d.date)}: ${peso(d.sales)}`}
          className={d.date === selected ? 'col col-on' : 'col'}
        >
          <span className="col-plot">
            <span className="col-value">{peso(d.sales)}</span>
            <span className="col-bar" style={{ height: `${(d.sales / max) * 82}%` }} />
          </span>
          <span className="col-day">{fmtDay(d.date).split(',')[0]}</span>
        </button>
      ))}
    </div>
  );
}

// ---------- Services ----------

function Services({ db }: { db: Db }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="page-head">
        <h1>Services and prices</h1>
        {!adding && (
          <button className="btn btn-main" onClick={() => setAdding(true)}>
            Add service
          </button>
        )}
      </div>
      <p className="hint">New prices apply to new washes only. Past receipts never change.</p>
      <div className="edit-list">
        {adding && <ServiceRow onSaved={() => setAdding(false)} />}
        {db.services.map((s) => (
          <ServiceRow key={s.id} service={s} />
        ))}
      </div>
    </>
  );
}

function ServiceRow({ service, onSaved }: { service?: Service; onSaved?: () => void }) {
  const [name, setName] = useState(service?.name ?? '');
  const [active, setActive] = useState(service?.active ?? true);
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(VEHICLES.map((v) => [v, service ? String(service.prices[v]) : ''])),
  );
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="edit-row"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          const p = Object.fromEntries(VEHICLES.map((v) => [v, readPesos(prices[v])])) as Service['prices'];
          change((d) => L.saveService(d, { id: service?.id, name, active, prices: p }));
          notify(`${name.trim()} saved.`);
          setError(null);
          onSaved?.();
        } catch (err) {
          setError(errorText(err));
        }
      }}
    >
      <label className="field field-wide">
        Service
        <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      </label>
      {VEHICLES.map((v) => (
        <label key={v} className="field field-price">
          {VEHICLE_LABEL[v]} (₱)
          <input
            inputMode="numeric"
            value={prices[v]}
            onChange={(e) => setPrices({ ...prices, [v]: e.target.value })}
          />
        </label>
      ))}
      <label className="check">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Offered
      </label>
      <button className="btn">Save</button>
      <FormError>{error}</FormError>
    </form>
  );
}

// ---------- Staff ----------

function StaffList({ db }: { db: Db }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="page-head">
        <h1>Staff</h1>
        {!adding && (
          <button className="btn btn-main" onClick={() => setAdding(true)}>
            Add staff
          </button>
        )}
      </div>
      <p className="hint">Each person signs in with their own PIN. Turn off “Working here” when someone leaves.</p>
      <div className="edit-list">
        {adding && <StaffRow onSaved={() => setAdding(false)} />}
        {db.staff.map((s) => (
          <StaffRow key={s.id} staff={s} />
        ))}
      </div>
    </>
  );
}

function StaffRow({ staff, onSaved }: { staff?: Staff; onSaved?: () => void }) {
  const [name, setName] = useState(staff?.name ?? '');
  const [role, setRole] = useState<Role>(staff?.role ?? 'washer');
  const [pin, setPin] = useState(staff?.pin ?? '');
  const [active, setActive] = useState(staff?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="edit-row"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          change((d) => L.saveStaff(d, { id: staff?.id, name, role, pin, active }));
          notify(`${name.trim()} saved.`);
          setError(null);
          onSaved?.();
        } catch (err) {
          setError(errorText(err));
        }
      }}
    >
      <label className="field field-wide">
        Name
        <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        Role
        {/* A saved role stays fixed so past washes and tips keep their washer. */}
        <select value={role} disabled={!!staff} onChange={(e) => setRole(e.target.value as Role)}>
          {Object.entries(ROLE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label className="field field-price">
        PIN
        <input inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Working here
      </label>
      <button className="btn">Save</button>
      <FormError>{error}</FormError>
    </form>
  );
}

// ---------- SMS and shop ----------

function SmsSettings({ db }: { db: Db }) {
  const [code, setCode] = useState(getSmsCode);
  return (
    <>
      <h1>SMS</h1>
      <p className="hint">
        “Simulated” means the text was written but not sent to a phone. Real texts start once a Semaphore API key is
        added in Vercel. The README lists the steps.
      </p>
      <form
        className="edit-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (act(() => setSmsCode(code.trim()), 'Access code saved on this device.')) setCode(code.trim());
        }}
      >
        <label className="field field-wide">
          SMS access code (only for real texts)
          <input type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        <button className="btn">Save code</button>
      </form>
      <h2>Messages</h2>
      <SmsLog db={db} />
    </>
  );
}

function Shop({ db }: { db: Db }) {
  const [shop, setShop] = useState(db.shop);
  const [error, setError] = useState<string | null>(null);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  return (
    <div className="narrow">
      <h1>Shop</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            change((d) => L.saveShop(d, shop));
            notify('Shop details saved.');
            setError(null);
          } catch (err) {
            setError(errorText(err));
          }
        }}
      >
        <label className="field">
          Shop name
          <input value={shop.name} maxLength={40} onChange={(e) => setShop({ ...shop, name: e.target.value })} />
        </label>
        <label className="field">
          Address, shown on receipts
          <input value={shop.address} maxLength={100} onChange={(e) => setShop({ ...shop, address: e.target.value })} />
        </label>
        <div className="two">
          <label className="field">
            Opens
            <select value={shop.openHour} onChange={(e) => setShop({ ...shop, openHour: Number(e.target.value) })}>
              {hours.map((h) => (
                <option key={h} value={h}>
                  {fmtHour(h)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Closes
            <select value={shop.closeHour} onChange={(e) => setShop({ ...shop, closeHour: Number(e.target.value) })}>
              {hours.slice(1).map((h) => (
                <option key={h} value={h}>
                  {fmtHour(h)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <FormError>{error}</FormError>
        <button className="btn btn-main">Save shop details</button>
      </form>

      <section className="danger">
        <h2>Records on this device</h2>
        <p>Everything is saved in this browser only. Other devices and browsers keep their own separate records.</p>
        <div className="cell-actions">
          <button
            className="btn"
            onClick={() => {
              if (confirm('Delete all customers, washes, payments, tips and reservations? This cannot be undone.'))
                act(
                  () => replaceDb({ ...emptyDb(), shop: db.shop, services: db.services, staff: db.staff }),
                  'All records cleared. Services and staff were kept.',
                );
            }}
          >
            Clear records
          </button>
          <button
            className="btn"
            onClick={() => {
              if (confirm('Replace everything, including staff and prices, with the sample data? This cannot be undone.'))
                act(() => {
                  const next = sampleDb();
                  replaceDb(next);
                  setShop(next.shop);
                }, 'Sample data restored.');
            }}
          >
            Restore sample data
          </button>
        </div>
      </section>
    </div>
  );
}
