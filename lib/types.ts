export const VEHICLES = ['motorcycle', 'sedan', 'suv', 'van'] as const;
export type Vehicle = (typeof VEHICLES)[number];
export const VEHICLE_LABEL: Record<Vehicle, string> = {
  motorcycle: 'Motorcycle',
  sedan: 'Sedan',
  suv: 'SUV',
  van: 'Van',
};

export type Role = 'owner' | 'cashier' | 'washer';
export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', cashier: 'Cashier', washer: 'Washer' };

export interface Service {
  id: string;
  name: string;
  active: boolean;
  prices: Record<Vehicle, number>; // whole pesos
}

export interface Staff {
  id: string;
  name: string;
  role: Role;
  pin: string;
  active: boolean;
}

export interface Customer {
  id: string;
  name: string;
  phone: string; // always 09XXXXXXXXX
  vehicle: Vehicle;
  plate: string;
}

export interface Payment {
  receiptNo: string;
  amount: number; // service total only; tips are never included here
  tip: number; // tip handed over in the same cash, shown on the receipt
  cash: number;
  change: number;
  paidAt: number;
  cashier: string;
}

export type JobStatus = 'waiting' | 'ongoing' | 'done' | 'cancelled';

export interface Job {
  id: string;
  customerId: string;
  vehicle: Vehicle;
  plate: string;
  // Names and prices are copied so later price changes never alter old records.
  lines: { serviceId: string; name: string; price: number }[];
  total: number;
  washerId: string | null;
  status: JobStatus;
  createdAt: number;
  startedAt: number | null;
  doneAt: number | null;
  payment: Payment | null;
}

export interface Tip {
  id: string;
  jobId: string;
  washerId: string;
  amount: number;
  recordedAt: number;
  cashier: string;
  receivedAt: number | null; // set only by the washer
}

export interface Reservation {
  id: string;
  customerId: string;
  date: string; // YYYY-MM-DD
  hour: number; // 0-23
  vehicle: Vehicle;
  plate: string;
  serviceIds: string[];
  status: 'booked' | 'arrived' | 'cancelled';
}

export interface Sms {
  id: string;
  jobId: string;
  to: string;
  body: string;
  at: number;
  status: 'sending' | 'simulated' | 'sent' | 'failed';
  error: string | null;
}

export interface Db {
  version: 1;
  shop: { name: string; address: string; openHour: number; closeHour: number };
  nextReceipt: number;
  services: Service[];
  staff: Staff[];
  customers: Customer[];
  jobs: Job[];
  tips: Tip[];
  reservations: Reservation[];
  sms: Sms[];
}
