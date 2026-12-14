export interface SmsDetails {
  shop: string;
  name: string;
  plate: string;
  balance: number;
}

// Uses "P" instead of the peso sign: one special character would turn the text
// into a costlier Unicode SMS.
export function doneMessage({ shop, name, plate, balance }: SmsDetails): string {
  const pay = balance > 0 ? ` Please pay P${balance} at the counter.` : '';
  return `Hi ${name}, your vehicle ${plate} is clean and ready for pick-up at ${shop}.${pay} Thank you!`;
}
