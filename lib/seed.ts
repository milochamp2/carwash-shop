import { addDays, dayKey } from './format';
import * as L from './logic';
import type { Db, Vehicle } from './types';

/** PINs of the sample accounts, shown on the sign-in page until they are changed. */
export const SAMPLE_PINS: Record<string, string> = {
  owner: '1111',
  cashier: '2222',
  w1: '3331',
  w2: '3332',
  w3: '3333',
  w4: '3334',
};

const price = (motorcycle: number, sedan: number, suv: number, van: number) => ({ motorcycle, sedan, suv, van });

export function emptyDb(): Db {
  return {
    version: 1,
    shop: { name: 'Bula Car Wash', address: '', openHour: 8, closeHour: 18 },
    nextReceipt: 1,
    services: [
      { id: 'body', name: 'Body wash', active: true, prices: price(80, 150, 200, 250) },
      { id: 'interior', name: 'Interior cleaning', active: true, prices: price(40, 120, 150, 200) },
      { id: 'wax', name: 'Wax', active: true, prices: price(100, 250, 320, 400) },
      { id: 'engine', name: 'Engine wash', active: true, prices: price(100, 300, 350, 400) },
      { id: 'tire', name: 'Tire black', active: true, prices: price(30, 60, 80, 100) },
    ],
    staff: [
      { id: 'owner', name: 'Ramon', role: 'owner', pin: SAMPLE_PINS.owner, active: true },
      { id: 'cashier', name: 'Liza', role: 'cashier', pin: SAMPLE_PINS.cashier, active: true },
      { id: 'w1', name: 'Jomar', role: 'washer', pin: SAMPLE_PINS.w1, active: true },
      { id: 'w2', name: 'Nestor', role: 'washer', pin: SAMPLE_PINS.w2, active: true },
      { id: 'w3', name: 'Badong', role: 'washer', pin: SAMPLE_PINS.w3, active: true },
      { id: 'w4', name: 'Arnel', role: 'washer', pin: SAMPLE_PINS.w4, active: true },
    ],
    customers: [],
    jobs: [],
    tips: [],
    reservations: [],
    sms: [],
  };
}

// The 0900 000 numbers are deliberately fake so a real SMS never reaches a stranger.
const PEOPLE: [string, string, Vehicle, string][] = [
  ['Maria Santos', '09000000001', 'sedan', 'NBC 1234'],
  ['Paolo Reyes', '09000000002', 'suv', 'NDA 5821'],
  ['Grace Lim', '09000000003', 'van', 'CAV 9047'],
  ['Dennis Cruz', '09000000004', 'motorcycle', '482 KLM'],
  ['Aisha Usman', '09000000005', 'sedan', 'NEX 3306'],
  ['Carlo Mendoza', '09000000006', 'suv', 'NGT 7715'],
];
const SETS = [['body'], ['body', 'interior'], ['body', 'wax'], ['body', 'tire'], ['body', 'interior', 'tire']];
const MIN = 60_000;

export function sampleDb(now = Date.now()): Db {
  const db = emptyDb();
  const today = dayKey(now);

  const finished = (n: number, start: number, opts: { tip: number; confirm: boolean; pay: boolean }) => {
    const [name, phone, vehicle, plate] = PEOPLE[n % PEOPLE.length];
    const washerId = `w${((n * 3 + Math.floor(n / 4)) % 4) + 1}`;
    const job = L.createWash(db, { name, phone, vehicle, plate, serviceIds: SETS[n % SETS.length], washerId }, start);
    const end = start + (28 + ((n * 7) % 24)) * MIN;
    if (opts.pay) {
      const cash = Math.ceil((job.total + opts.tip) / 100) * 100;
      L.recordPayment(db, job.id, { cash, tip: opts.tip, cashier: 'Liza' }, start + 2 * MIN);
    }
    L.markDone(db, job.id, end).status = 'simulated';
    if (opts.confirm) L.tipsFor(db, job.id).forEach((t) => (t.receivedAt = end + 5 * MIN));
  };

  let n = 0;
  [5, 7, 4, 6, 8, 6].forEach((count, i) => {
    const [y, m, d] = addDays(today, i - 6).split('-').map(Number);
    for (let k = 0; k < count; k++, n++) {
      const tip = [20, 0, 50, 0, 30, 100, 0][n % 7];
      finished(n, new Date(y, m - 1, d, 8 + k, 10).getTime(), { tip, confirm: true, pay: true });
    }
  });

  // Today: three finished cars (one tip not handed over, one unpaid) and two being washed.
  finished(n++, now - 170 * MIN, { tip: 50, confirm: true, pay: true });
  finished(n++, now - 120 * MIN, { tip: 40, confirm: false, pay: true });
  finished(n++, now - 70 * MIN, { tip: 0, confirm: false, pay: false });

  const start = (i: number, washerId: string, mins: number, serviceIds: string[]) => {
    const [name, phone, vehicle, plate] = PEOPLE[i];
    L.createWash(db, { name, phone, vehicle, plate, serviceIds, washerId }, now - mins * MIN);
  };
  start(0, 'w1', 18, ['body', 'wax']);
  start(5, 'w3', 6, ['body', 'interior']);

  const book = (i: number, hour: number, serviceIds: string[]) => {
    const [, phone, vehicle, plate] = PEOPLE[i];
    const customerId = L.customerByPhone(db, phone)!.id;
    L.reserve(db, { customerId, date: addDays(today, 1), hour, vehicle, plate, serviceIds }, now);
  };
  book(1, 9, ['body', 'interior']);
  book(4, 10, ['body']);
  return db;
}
