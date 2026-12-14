import { createHash, timingSafeEqual } from 'node:crypto';
import { normalizePhone } from '@/lib/format';
import { doneMessage } from '@/lib/sms';

const hash = (s: string) => createHash('sha256').update(s).digest();
const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const key = process.env.SEMAPHORE_API_KEY;
  if (!key) return Response.json({ status: 'simulated' });

  // The site is public, so real texts need a code only the shop knows.
  const code = process.env.SMS_ACCESS_CODE;
  if (!code) return fail(503, 'Set SMS_ACCESS_CODE in Vercel to turn on real texts.');
  let given = '';
  try {
    given = decodeURIComponent(req.headers.get('x-sms-code') ?? '');
  } catch {
    // A malformed code is treated as a wrong one.
  }
  if (!timingSafeEqual(hash(given), hash(code)))
    return fail(401, 'The SMS access code is missing or wrong. The owner can enter it under SMS.');

  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const to = normalizePhone(text(b?.to, 20));
  const shop = text(b?.shop, 40);
  const name = text(b?.name, 40);
  const plate = text(b?.plate, 15);
  const balance = b?.balance;
  if (!to || !shop || !name || !plate || typeof balance !== 'number' || !Number.isInteger(balance) || balance < 0)
    return fail(400, 'The message details are incomplete.');

  const form = new URLSearchParams({ apikey: key, number: to, message: doneMessage({ shop, name, plate, balance }) });
  if (process.env.SEMAPHORE_SENDER_NAME) form.set('sendername', process.env.SEMAPHORE_SENDER_NAME);
  try {
    const res = await fetch('https://api.semaphore.co/api/v4/messages', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    const data: unknown = await res.json();
    // Success is a list of messages; problems come back as an object of errors.
    if (res.ok && Array.isArray(data) && data[0]?.message_id) return Response.json({ status: 'sent' });
    console.error('Semaphore rejected the message', res.status, JSON.stringify(data));
    return fail(502, 'Semaphore rejected the message. Check your credits and sender name.');
  } catch (e) {
    console.error('Semaphore request failed', e);
    return fail(502, 'Semaphore is not responding. Try again.');
  }
}
