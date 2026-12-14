// All business rules live here as plain functions. Each one changes the draft it
// is given, or throws an Error whose message is shown to the user.
import { dayKey, normalizePhone } from './format';
import { doneMessage } from './sms';
import type { Customer, Db, Job, Reservation, Role, Service, Sms, Staff, Tip, Vehicle } from './types';

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function find<T extends { id: string }>(list: T[], id: string, what: string): T {
  const hit = list.find((x) => x.id === id);
  if (!hit) throw new Error(`That ${what} no longer exists.`);
  return hit;
}

function checkPesos(n: number, what: string, min = 0) {
  if (!Number.isInteger(n) || n < min || n > 1_000_000)
    throw new Error(`${what} must be a whole peso amount${min > 0 ? ` of at least ₱${min}` : ''}.`);
}

const cleanPlate = (p: string) => p.trim().toUpperCase().replace(/\s+/g, ' ');
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// ---------- Lookups ----------

export const activeWashers = (db: Db) => db.staff.filter((s) => s.role === 'washer' && s.active);
export const currentJob = (db: Db, washerId: string) =>
  db.jobs.find((j) => j.washerId === washerId && j.status === 'ongoing');
export const freeWashers = (db: Db) => activeWashers(db).filter((w) => !currentJob(db, w.id));
export const customerByPhone = (db: Db, phone: string) => {
  const p = normalizePhone(phone);
  return p ? db.customers.find((c) => c.phone === p) : undefined;
};
export const tipsFor = (db: Db, jobId: string) => db.tips.filter((t) => t.jobId === jobId);
export const staffName = (db: Db, id: string | null) => db.staff.find((s) => s.id === id)?.name ?? 'Not assigned';
export const customerOf = (db: Db, x: { customerId: string }) => db.customers.find((c) => c.id === x.customerId)!;
export const unpaid = (db: Db) => db.jobs.filter((j) => !j.payment && j.status !== 'cancelled');

// ---------- Cashier: customers and washes ----------

export interface WashInput {
  phone: string;
  name: string;
  vehicle: Vehicle;
  plate: string;
  serviceIds: string[];
  washerId: string | null;
  reservationId?: string | null;
}

export function saveCustomer(db: Db, input: Pick<WashInput, 'phone' | 'name' | 'vehicle' | 'plate'>): Customer {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new Error('Enter an 11-digit cellphone number that starts with 09.');
  const name = input.name.trim();
  if (!name) throw new Error("Enter the customer's name.");
  const plate = cleanPlate(input.plate);
  if (!plate) throw new Error('Enter the plate number.');
  const data = { phone, name, vehicle: input.vehicle, plate };
  const existing = db.customers.find((c) => c.phone === phone);
  if (existing) return Object.assign(existing, data);
  const created = { id: newId(), ...data };
  db.customers.push(created);
  return created;
}

function requireFree(db: Db, washerId: string) {
  const w = find(db.staff, washerId, 'washer');
  if (w.role !== 'washer' || !w.active) throw new Error(`${w.name} is not an active washer.`);
  if (currentJob(db, washerId)) throw new Error(`${w.name} is still washing another car.`);
}

export function createWash(db: Db, input: WashInput, now = Date.now()): Job {
  const services = input.serviceIds.map((id) => find(db.services, id, 'service'));
  if (!services.length) throw new Error('Choose at least one service.');
  const inactive = services.find((s) => !s.active);
  if (inactive) throw new Error(`${inactive.name} is no longer offered. Choose another service.`);
  if (input.washerId) requireFree(db, input.washerId);
  const reservation = input.reservationId ? find(db.reservations, input.reservationId, 'reservation') : null;
  if (reservation && reservation.status !== 'booked')
    throw new Error('That reservation was already used or cancelled.');

  const customer = saveCustomer(db, input);
  if (db.jobs.some((j) => j.plate === customer.plate && (j.status === 'waiting' || j.status === 'ongoing')))
    throw new Error(`${customer.plate} is already in the shop.`);

  const lines = services.map((s) => ({ serviceId: s.id, name: s.name, price: s.prices[input.vehicle] }));
  const job: Job = {
    id: newId(),
    customerId: customer.id,
    vehicle: input.vehicle,
    plate: customer.plate,
    lines,
    total: sum(lines.map((l) => l.price)),
    washerId: input.washerId,
    status: input.washerId ? 'ongoing' : 'waiting',
    createdAt: now,
    startedAt: input.washerId ? now : null,
    doneAt: null,
    payment: null,
  };
  db.jobs.push(job);
  if (reservation) reservation.status = 'arrived';
  return job;
}

export function assignWasher(db: Db, jobId: string, washerId: string, now = Date.now()) {
  const job = find(db.jobs, jobId, 'wash');
  if (job.status !== 'waiting') throw new Error('This car already has a washer.');
  requireFree(db, washerId);
  job.washerId = washerId;
  job.status = 'ongoing';
  job.startedAt = now;
}

export function cancelWash(db: Db, jobId: string) {
  const job = find(db.jobs, jobId, 'wash');
  if (job.status !== 'waiting' && job.status !== 'ongoing') throw new Error('Only a wash in progress can be cancelled.');
  if (job.payment || tipsFor(db, jobId).length)
    throw new Error('This wash already has a payment or tip recorded, so it cannot be cancelled.');
  job.status = 'cancelled';
}

/** Marks the wash done and queues the customer's text message. */
export function markDone(db: Db, jobId: string, now = Date.now()): Sms {
  const job = find(db.jobs, jobId, 'wash');
  if (job.status !== 'ongoing') throw new Error('This wash is not ongoing.');
  job.status = 'done';
  job.doneAt = now;
  const c = customerOf(db, job);
  const sms: Sms = {
    id: newId(),
    jobId,
    to: c.phone,
    body: doneMessage({ shop: db.shop.name, name: c.name, plate: job.plate, balance: job.payment ? 0 : job.total }),
    at: now,
    status: 'sending',
    error: null,
  };
  db.sms.push(sms);
  return sms;
}

// ---------- Payments and tips ----------

export function recordPayment(
  db: Db,
  jobId: string,
  { cash, tip, cashier }: { cash: number; tip: number; cashier: string },
  now = Date.now(),
) {
  const job = find(db.jobs, jobId, 'wash');
  if (job.status === 'cancelled') throw new Error('This wash was cancelled.');
  if (job.payment) throw new Error('This wash is already paid.');
  checkPesos(cash, 'Cash received');
  checkPesos(tip, 'Tip');
  const change = cash - job.total - tip;
  if (change < 0) throw new Error(`Cash is short by ₱${-change}.`);
  if (tip > 0) addTip(db, jobId, tip, cashier, now);
  job.payment = {
    receiptNo: 'CW-' + String(db.nextReceipt++).padStart(5, '0'),
    amount: job.total,
    tip,
    cash,
    change,
    paidAt: now,
    cashier,
  };
}

export function addTip(db: Db, jobId: string, amount: number, cashier: string, now = Date.now()): Tip {
  const job = find(db.jobs, jobId, 'wash');
  if (!job.washerId || job.status === 'cancelled') throw new Error('Assign a washer before recording a tip.');
  checkPesos(amount, 'Tip', 1);
  const tip: Tip = { id: newId(), jobId, washerId: job.washerId, amount, recordedAt: now, cashier, receivedAt: null };
  db.tips.push(tip);
  return tip;
}

/** Only the washer who did the wash can confirm that the tip reached them. */
export function confirmTip(db: Db, tipId: string, washerId: string, now = Date.now()) {
  const tip = find(db.tips, tipId, 'tip');
  if (tip.washerId !== washerId) throw new Error('This tip belongs to another washer.');
  if (tip.receivedAt) throw new Error('This tip was already confirmed.');
  tip.receivedAt = now;
}

// ---------- Reservations ----------

/** One car per active washer per hour. */
export function slots(db: Db, date: string, now = Date.now()) {
  const capacity = activeWashers(db).length;
  const today = dayKey(now);
  const out: { hour: number; left: number; past: boolean }[] = [];
  for (let hour = db.shop.openHour; hour < db.shop.closeHour; hour++) {
    const taken = db.reservations.filter((r) => r.status === 'booked' && r.date === date && r.hour === hour).length;
    const past = date < today || (date === today && hour <= new Date(now).getHours());
    out.push({ hour, left: Math.max(0, capacity - taken), past });
  }
  return out;
}

export function reserve(
  db: Db,
  input: Omit<Reservation, 'id' | 'status'>,
  now = Date.now(),
): Reservation {
  find(db.customers, input.customerId, 'customer');
  const slot = slots(db, input.date, now).find((s) => s.hour === input.hour);
  if (!slot) throw new Error('Choose a time.');
  if (slot.past) throw new Error('That time has already passed. Choose a later one.');
  if (!slot.left) throw new Error('That time is fully booked. Choose another one.');
  const plate = cleanPlate(input.plate);
  if (!plate) throw new Error('Enter the plate number.');
  if (!input.serviceIds.length) throw new Error('Choose at least one service.');
  if (input.serviceIds.some((id) => !find(db.services, id, 'service').active))
    throw new Error('One of those services is no longer offered.');
  if (db.reservations.some((r) => r.status === 'booked' && r.plate === plate && r.date === input.date))
    throw new Error(`${plate} already has a reservation on that day.`);
  const r: Reservation = { ...input, id: newId(), plate, status: 'booked' };
  db.reservations.push(r);
  return r;
}

export function cancelReservation(db: Db, id: string) {
  const r = find(db.reservations, id, 'reservation');
  if (r.status !== 'booked') throw new Error('That reservation was already used or cancelled.');
  r.status = 'cancelled';
}

// ---------- Owner ----------

export function saveService(db: Db, input: Omit<Service, 'id'> & { id?: string }) {
  const name = input.name.trim();
  if (!name) throw new Error('Enter the service name.');
  if (db.services.some((s) => s.id !== input.id && s.name.toLowerCase() === name.toLowerCase()))
    throw new Error(`There is already a service called ${name}.`);
  Object.values(input.prices).forEach((p) => checkPesos(p, 'Price', 1));
  const data = { name, active: input.active, prices: { ...input.prices } };
  if (input.id) Object.assign(find(db.services, input.id, 'service'), data);
  else db.services.push({ id: newId(), ...data });
}

export function saveStaff(db: Db, input: Omit<Staff, 'id'> & { id?: string }) {
  const name = input.name.trim();
  if (!name) throw new Error("Enter the staff member's name.");
  if (!/^\d{4,6}$/.test(input.pin)) throw new Error('The PIN must be 4 to 6 digits.');
  if (db.staff.some((s) => s.id !== input.id && s.name.toLowerCase() === name.toLowerCase()))
    throw new Error(`There is already someone called ${name}.`);
  const data: { name: string; role: Role; pin: string; active: boolean } = {
    name,
    role: input.role,
    pin: input.pin,
    active: input.active,
  };
  if (!input.id) {
    db.staff.push({ id: newId(), ...data });
    return;
  }
  const s = find(db.staff, input.id, 'staff member');
  if ((!input.active || input.role !== s.role) && currentJob(db, s.id))
    throw new Error(`${s.name} is washing a car. Finish that wash first.`);
  Object.assign(s, data);
  if (!db.staff.some((x) => x.role === 'owner' && x.active)) throw new Error('The shop needs at least one active owner.');
}

export function saveShop(db: Db, shop: Db['shop']) {
  if (!shop.name.trim()) throw new Error('Enter the shop name.');
  if (shop.closeHour <= shop.openHour) throw new Error('Closing time must be later than opening time.');
  db.shop = { ...shop, name: shop.name.trim(), address: shop.address.trim() };
}

export function checkPin(db: Db, staffId: string, pin: string): Staff {
  const s = find(db.staff, staffId, 'staff member');
  if (!s.active || s.pin !== pin) throw new Error('That PIN does not match. Try again.');
  return s;
}

// ---------- Reports ----------

export function dailyReport(db: Db, date: string) {
  const paid = db.jobs.filter((j) => j.payment && dayKey(j.payment.paidAt) === date);
  const done = db.jobs.filter((j) => j.doneAt && dayKey(j.doneAt) === date);
  const tips = db.tips.filter((t) => dayKey(t.recordedAt) === date);

  const washers = db.staff
    .filter((s) => s.role === 'washer')
    .map((w) => {
      const mine = done.filter((j) => j.washerId === w.id);
      const myTips = tips.filter((t) => t.washerId === w.id);
      return {
        id: w.id,
        name: w.name,
        cars: mine.length,
        value: sum(mine.map((j) => j.total)),
        avgMinutes: mine.length
          ? Math.round(sum(mine.map((j) => j.doneAt! - j.startedAt!)) / mine.length / 60_000)
          : null,
        tips: sum(myTips.map((t) => t.amount)),
        tipsPending: sum(myTips.filter((t) => !t.receivedAt).map((t) => t.amount)),
      };
    });

  return {
    sales: sum(paid.map((j) => j.payment!.amount)),
    paid: paid.sort((a, b) => a.payment!.paidAt - b.payment!.paidAt),
    cars: done.length,
    tips: sum(tips.map((t) => t.amount)),
    tipsPending: sum(tips.filter((t) => !t.receivedAt).map((t) => t.amount)),
    washers,
  };
}
