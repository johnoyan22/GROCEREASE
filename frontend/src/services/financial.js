import { createCheckoutKey } from './checkout.js';
export const financialKey = () => createCheckoutKey();
export const phpInput = cents => (Number(cents) / 100).toFixed(2);
export function financialPayload(action, form, mode, key) {
  const common = { mode, idempotency_key: key, reason: form.reason };
  switch (action) {
    case 'record_subscription': return { mode, idempotency_key: key,
      ...(form.bill_id ? { id: Number(form.bill_id) } : { coverage_from: form.coverage_from, due_on: form.due_on, expected_version: form.expected_version }),
      amount: form.amount, paid_on: form.paid_on, method: form.method, evidence: form.evidence, received_and_verified: form.received_and_verified };
    case 'paid_subscription': return { ...common, ...(form.bill_id ? { id: Number(form.bill_id) } : { coverage_from: form.coverage_from, due_on: form.due_on, expected_version: form.expected_version }),
      amount: form.amount, paid_on: form.paid_on, method: form.method, evidence: form.evidence, allocation: form.allocation, ...(form.initial_rate ? { rate: form.initial_rate } : {}) };
    case 'allocate_receipt': return { ...common, id: form.id, allocation: form.allocation, ...(form.initial_rate ? { rate: form.initial_rate } : {}) };
    case 'markup': return { ...common, expected_version: form.expected_version, rate_bps: form.markup_percent === '' ? null : percentBps(form.markup_percent), approval_note: form.approval_note || null };
    case 'agreement': return { ...common, reason: form.reason || undefined, amount: form.amount, period: form.period, starts_on: form.starts_on, status: form.status, expected_version: form.expected_version };
    case 'bill': return { ...common, coverage_from: form.coverage_from, due_on: form.due_on, expected_version: form.expected_version };
    case 'payment': return { ...common, id: form.id, amount: form.amount, paid_on: form.paid_on, method: form.method, evidence: form.evidence };
    case 'contribute': return { ...common, id: form.id, amount: form.amount };
    case 'verify': case 'reverse_payment': return { ...common, id: form.id, expected_version: form.expected_version };
    case 'void_bill': case 'return_contribution': return { ...common, id: form.id };
    case 'policy': return { ...common, expected_version: form.expected_version, fee_enabled: form.fee_enabled, rate_bps: percentBps(form.rate_percent), cap: form.cap || null,
      approval_note: form.approval_note || null, digital_enabled: form.digital_enabled, digital_methods: form.digital_methods };
    default: throw new Error('Unsupported financial action.');
  }
}

export function percentBps(value) {
  if (!/^(0|[1-9][0-9]{0,3})(\.[0-9]{1,2})?$/.test(String(value))) throw new Error('Use a percentage with up to two decimal places.');
  const [whole, fraction = ''] = String(value).split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2,'0'));
}
