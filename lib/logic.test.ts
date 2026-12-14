import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, dayKey, normalizePhone, toCsv } from './format';
import * as L from './logic';
import { emptyDb, sampleDb } from './seed';
import type { Db } from './types';

const NOW = new Date(2026, 11, 14, 10, 30).getTime();
const input = {
  phone: '0900 000 0009',
  name: 'Ana',
  vehicle: 'sedan' as const,
  plate: 'abc  123',
  serviceIds: ['body', 'wax'],
  washerId: 'w1',
};
let db: Db;
beforeEach(() => {
  db = emptyDb();
});

describe('washes', () => {
  it('records the customer, total and washer', () => {
    const j = L.createWash(db, input, NOW);
    expect(j).toMatchObject({ total: 400, status: 'ongoing', plate: 'ABC 123' });
    expect(db.customers[0].phone).toBe('09000000009');
  });
  it('refuses a busy washer and a car already inside', () => {
    L.createWash(db, input, NOW);
    expect(() => L.createWash(db, { ...input, plate: 'XYZ 1' }, NOW)).toThrow(/still washing/);
    expect(() => L.createWash(db, { ...input, washerId: 'w2' }, NOW)).toThrow(/already in the shop/);
  });
  it('queues a car, then assigns and finishes it', () => {
    const j = L.createWash(db, { ...input, washerId: null }, NOW);
    expect(() => L.markDone(db, j.id, NOW)).toThrow();
    L.assignWasher(db, j.id, 'w2', NOW);
    const sms = L.markDone(db, j.id, NOW);
    expect(sms.body).toContain('Please pay P400');
    expect(L.freeWashers(db)).toHaveLength(4);
  });
  it('keeps old prices on old records', () => {
    const j = L.createWash(db, input, NOW);
    L.saveService(db, { ...db.services[0], prices: { motorcycle: 1, sedan: 999, suv: 1, van: 1 } });
    expect(j.total).toBe(400);
  });
});

describe('payments and tips', () => {
  it('keeps the tip out of sales and computes change', () => {
    const j = L.createWash(db, input, NOW);
    L.recordPayment(db, j.id, { cash: 500, tip: 50, cashier: 'Liza' }, NOW);
    expect(j.payment).toMatchObject({ amount: 400, tip: 50, change: 50, receiptNo: 'CW-00001' });
    expect(L.dailyReport(db, dayKey(NOW))).toMatchObject({ sales: 400, tips: 50, tipsPending: 50 });
  });
  it('refuses short cash, double payment and bad amounts', () => {
    const j = L.createWash(db, input, NOW);
    expect(() => L.recordPayment(db, j.id, { cash: 420, tip: 50, cashier: 'Liza' })).toThrow(/short by ₱30/);
    expect(db.tips).toHaveLength(0);
    expect(() => L.recordPayment(db, j.id, { cash: NaN, tip: 0, cashier: 'Liza' })).toThrow();
    L.recordPayment(db, j.id, { cash: 400, tip: 0, cashier: 'Liza' });
    expect(() => L.recordPayment(db, j.id, { cash: 400, tip: 0, cashier: 'Liza' })).toThrow(/already paid/);
    expect(() => L.cancelWash(db, j.id)).toThrow();
  });
  it('lets only the assigned washer confirm a tip, once', () => {
    const j = L.createWash(db, input, NOW);
    const t = L.addTip(db, j.id, 20, 'Liza', NOW);
    expect(() => L.confirmTip(db, t.id, 'w2')).toThrow(/another washer/);
    L.confirmTip(db, t.id, 'w1');
    expect(() => L.confirmTip(db, t.id, 'w1')).toThrow(/already/);
  });
});

describe('reservations', () => {
  const book = (plate: string, hour = 11, date = dayKey(NOW)) =>
    L.reserve(
      db,
      { customerId: db.customers[0].id, date, hour, vehicle: 'sedan', plate, serviceIds: ['body'] },
      NOW,
    );
  beforeEach(() => {
    L.saveCustomer(db, input);
  });
  it('limits each hour to the number of washers', () => {
    ['A', 'B', 'C', 'D'].forEach((p) => book(p));
    expect(() => book('E')).toThrow(/fully booked/);
    L.cancelReservation(db, db.reservations[0].id);
    book('E');
  });
  it('refuses past times, closed hours and repeat bookings', () => {
    expect(() => book('A', 10)).toThrow(/passed/);
    expect(() => book('A', 8, addDays(dayKey(NOW), -1))).toThrow(/passed/);
    expect(() => book('A', 20)).toThrow(/Choose a time/);
    book('A');
    expect(() => book('a', 14)).toThrow(/already has/);
  });
  it('is used up when the car arrives', () => {
    const r = book('A');
    L.createWash(db, { ...input, reservationId: r.id }, NOW);
    expect(r.status).toBe('arrived');
  });
});

describe('owner rules', () => {
  it('always keeps an owner and protects a working washer', () => {
    expect(() => L.saveStaff(structuredClone(db), { ...db.staff[0], active: false })).toThrow(/owner/);
    L.createWash(db, input, NOW);
    expect(() => L.saveStaff(db, { ...db.staff[2], active: false })).toThrow(/washing/);
  });
});

it('normalizes Philippine numbers', () => {
  for (const p of ['+63 917 123 4567', '9171234567', '0917-123-4567']) expect(normalizePhone(p)).toBe('09171234567');
  expect(normalizePhone('12345')).toBeNull();
});

it('neutralizes formulas in CSV', () => {
  expect(toCsv([['=1+1', 5]])).toBe(`"'=1+1","5"`);
});

it('builds sample data at any hour of the day', () => {
  for (let h = 0; h < 24; h++) {
    const s = sampleDb(new Date(2026, 11, 14, h, 5).getTime());
    expect(s.jobs.filter((j) => j.status === 'ongoing')).toHaveLength(2);
    expect(L.unpaid(s)).toHaveLength(3);
  }
});
