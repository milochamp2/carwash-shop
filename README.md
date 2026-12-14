# Car Wash Management System

A web-based car wash system with SMS notification, worker assignment, tip tracking and online reservation.

## Try it

Sample records load the first time you open the site. Use one browser with several tabs: each tab can be signed in as a different person, and changes appear in the other tabs right away.

| Who | How to sign in |
| --- | --- |
| Customer | Home page, number `0900 000 0001` (up to `0900 000 0006`) |
| Cashier | Staff sign-in, Liza, PIN `2222` |
| Washer | Jomar `3331`, Nestor `3332`, Badong `3333`, Arnel `3334` |
| Owner | Ramon, PIN `1111` |

A five-minute demo:

1. As **Liza**, choose New wash, enter a cellphone number and services, and assign a free washer.
2. Take payment and add a tip. Open the receipt.
3. As the **washer** in a second tab, mark the car as done. The text to the customer appears under Text messages.
4. Still as the washer, confirm the tip with "I got this". Nobody else can confirm it.
5. As the **customer** in a third tab, see the car's status and the confirmed tip, then reserve the next wash.
6. As **Ramon**, open the daily report, which keeps tips apart from sales.

## Where each objective is found

| Objective | Screen |
| --- | --- |
| 1. Record customer, services and washer | Cashier: New wash |
| 2. Payment and proof of payment | Cashier: Take payment, then the receipt number |
| 3. Tip tracking | Cashier records, washer confirms, owner sees unconfirmed tips |
| 4. SMS when the wash is done | Sent by "Mark as done", listed under Text messages |
| 5. Reservation for returning customers | Customer page |
| 6. Sales, tip and worker reports | Owner: Reports, with print and CSV |
| 7. Testing | `npm test` covers the rules; user evaluation is still to be done by the researchers |

## Know the limits

- **Records stay in one browser.** They are not shared between devices. A classmate who opens the link gets their own separate sample shop. Clearing the browser's site data deletes the records.
- **The PINs are for demonstration.** Because records live in the browser, a technical user could read or change them. Do not use this version for a real shop or with real customer details. That needs a shared database and server-side sign-in.
- **Texts are simulated** until the steps below are done.
- The receipt is a proof of payment, not an official BIR receipt.

## Run it on your computer

Needs Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Put it on Vercel

1. Push this project to GitHub.
2. In Vercel, choose Add New, then Project, and import the repository.
3. Keep every setting as it is and choose Deploy. No environment variables are needed.

## Send real texts (optional)

1. Create an account at [semaphore.co](https://semaphore.co) and buy credits.
2. In Vercel, under Settings, then Environment Variables, add `SEMAPHORE_API_KEY` and `SMS_ACCESS_CODE` (a long password you make up).
3. Redeploy.
4. Sign in as the owner, open SMS, and enter the same access code. Do this in each browser that sends texts.

The sample customers use fake numbers, so texts to them will not arrive.

## Code map

- `lib/logic.ts`: all the rules (washes, payments, tips, reservations, reports)
- `lib/store.ts`: saving to the browser; replace this to use a database
- `app/`: one folder per screen, plus `app/api/sms` for sending texts
- `components/`: shared forms and dialogs
