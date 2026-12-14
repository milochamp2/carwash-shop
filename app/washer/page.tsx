'use client';
import { act, Frame, Loading, minutes, Plate, useAuth, useNow } from '@/components/ui';
import { finishWash } from '@/components/wash';
import { dayKey, fmtDateTime, fmtTime, peso } from '@/lib/format';
import * as L from '@/lib/logic';
import { change } from '@/lib/store';
import { VEHICLE_LABEL } from '@/lib/types';

export default function WasherHome() {
  const auth = useAuth(['washer']);
  const now = useNow();
  if (!auth) return <Loading />;
  const { db, session } = auth;

  const job = L.currentJob(db, session.id);
  const mine = db.tips.filter((t) => t.washerId === session.id);
  const pending = mine.filter((t) => !t.receivedAt);
  const received = mine.filter((t) => t.receivedAt).sort((a, b) => b.receivedAt! - a.receivedAt!);
  const doneToday = db.jobs
    .filter((j) => j.washerId === session.id && j.doneAt && dayKey(j.doneAt) === dayKey(now))
    .sort((a, b) => b.doneAt! - a.doneAt!);
  const plateOf = (jobId: string) => db.jobs.find((j) => j.id === jobId)!.plate;

  return (
    <Frame {...auth}>
      <div className="narrow">
        <section className="bays bays-one" aria-label="Your car">
          <article className={job ? 'bay' : 'bay bay-free'}>
            <h1>{job ? 'Washing now' : 'No car right now'}</h1>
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
                </div>
              </>
            ) : (
              <p>The cashier will assign your next one.</p>
            )}
          </article>
        </section>

        <section>
          <h2>Tips waiting for you</h2>
          {pending.length ? (
            <ul className="rows">
              {pending.map((t) => (
                <li key={t.id}>
                  <b className="tip-amount">{peso(t.amount)}</b>
                  <span className="grow">
                    <Plate>{plateOf(t.jobId)}</Plate>
                    <br />
                    <span className="soft">
                      Recorded by {t.cashier}, {fmtTime(t.recordedAt)}
                    </span>
                  </span>
                  <button
                    className="btn btn-main"
                    onClick={() =>
                      act(() => change((d) => L.confirmTip(d, t.id, session.id)), `You confirmed ${peso(t.amount)}.`)
                    }
                  >
                    I got this
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Nothing to collect. New tips appear here as soon as the cashier records them.</p>
          )}
        </section>

        <section>
          <h2>Finished today</h2>
          {doneToday.length ? (
            <ul className="rows">
              {doneToday.map((j) => (
                <li key={j.id}>
                  <Plate>{j.plate}</Plate>
                  <span className="grow">{j.lines.map((l) => l.name).join(', ')}</span>
                  <span className="soft">{minutes(j.startedAt!, j.doneAt!)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">No finished cars yet today.</p>
          )}
        </section>

        {received.length > 0 && (
          <section>
            <h2>Tips you received</h2>
            <ul className="rows">
              {received.slice(0, 10).map((t) => (
                <li key={t.id}>
                  <b>{peso(t.amount)}</b>
                  <span className="grow">
                    <Plate>{plateOf(t.jobId)}</Plate>
                  </span>
                  <span className="soft">{fmtDateTime(t.receivedAt!)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Frame>
  );
}
