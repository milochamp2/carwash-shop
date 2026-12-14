'use client';
import { useParams, useRouter } from 'next/navigation';
import { Loading, Plate, useAuth } from '@/components/ui';
import { fmtDateTime, fmtPhone, peso } from '@/lib/format';
import * as L from '@/lib/logic';
import { VEHICLE_LABEL } from '@/lib/types';

export default function Receipt() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const auth = useAuth(['cashier', 'owner', 'customer']);
  if (!auth) return <Loading />;
  const { db, session } = auth;
  const job = db.jobs.find((j) => j.id === id);
  const allowed = job && (session.role !== 'customer' || job.customerId === session.id);

  if (!job?.payment || !allowed)
    return (
      <main className="receipt-page">
        <p>There is no receipt here. It may belong to another customer, or the wash is not paid yet.</p>
        <button className="btn" onClick={() => router.back()}>
          Go back
        </button>
      </main>
    );

  const p = job.payment;
  const c = L.customerOf(db, job);
  return (
    <main className="receipt-page">
      <article className="receipt">
        <h1>{db.shop.name}</h1>
        {db.shop.address && <p>{db.shop.address}</p>}
        <p>
          Proof of payment {p.receiptNo}
          <br />
          {fmtDateTime(p.paidAt)}
        </p>
        <p className="receipt-car">
          <Plate big>{job.plate}</Plate>
          {VEHICLE_LABEL[job.vehicle]}
        </p>
        <dl>
          <dt>Customer</dt>
          <dd>{c.name}</dd>
          <dt>Cellphone</dt>
          <dd>{fmtPhone(c.phone)}</dd>
          <dt>Washer</dt>
          <dd>{L.staffName(db, job.washerId)}</dd>
          <dt>Cashier</dt>
          <dd>{p.cashier}</dd>
        </dl>
        <dl>
          {job.lines.map((l) => (
            <div key={l.serviceId}>
              <dt>{l.name}</dt>
              <dd>{peso(l.price)}</dd>
            </div>
          ))}
          <div className="receipt-total">
            <dt>Services paid</dt>
            <dd>{peso(p.amount)}</dd>
          </div>
        </dl>
        <dl>
          {p.tip > 0 && (
            <div>
              <dt>Tip for {L.staffName(db, job.washerId)}</dt>
              <dd>{peso(p.tip)}</dd>
            </div>
          )}
          <div>
            <dt>Cash received</dt>
            <dd>{peso(p.cash)}</dd>
          </div>
          <div>
            <dt>Change</dt>
            <dd>{peso(p.change)}</dd>
          </div>
        </dl>
      </article>
      <div className="receipt-actions">
        <button className="btn btn-main" onClick={() => window.print()}>
          Print receipt
        </button>
        <button className="btn" onClick={() => router.back()}>
          Go back
        </button>
      </div>
    </main>
  );
}
