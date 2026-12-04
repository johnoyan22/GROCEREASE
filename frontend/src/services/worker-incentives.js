export const incentiveStatus = value => ({ not_included: 'Not included', committed: 'Committed — not earned', earned: 'Earned', earned_unpaid: 'Earned / unpaid',
  earned_paid: 'Payment recorded', payment_recorded: 'Payment recorded', released: 'Released', requires_review: 'Requires review', corrected: 'Mistaken record corrected',
  inactive: 'Inactive / paused', active: 'Active', closed: 'Closed' }[value] ?? value);
export const workerRole = value => ({ picker: 'Picker', packer: 'Packer', picker_packer: 'Picker/Packer', preparing: 'Picker/Packer', picking: 'Picking', packing: 'Packing' }[value] ?? value);
export const creditLabel = units => { const value = Number(units); return String(Math.trunc(value / 1000)) + (value % 1000 ? '.'+String(value % 1000).padStart(3, '0').replace(/0+$/, '') : ''); };
export function incentivePayload(action, form, mode, idempotencyKey) {
  if (action === 'add_fund') return { mode, idempotency_key: idempotencyKey, amount: form.amount };
  const base = { mode, idempotency_key: idempotencyKey, reason: form.reason };
  if (action === 'configure') return { ...base, rate: form.rate, ...(form.credits == null ? {} : { credits: Number(form.credits) }), effective_on: form.effective_on, expected_plan_id: form.expected_plan_id ?? null, expected_version: Number(form.expected_version) };
  if (action === 'plan') return { ...base, name: form.name, rate: form.rate, effective_on: form.effective_on };
  if (action === 'rules') return { ...base, id: Number(form.id), expected_version: Number(form.expected_version), rate: form.rate, effective_on: form.effective_on, status: form.status };
  if (['allocate', 'return_unused'].includes(action)) return { ...base, id: Number(form.id), expected_version: Number(form.expected_version), amount: form.amount };
  if (action === 'allocate_receipt') return { ...base, id: Number(form.receipt_id), allocation: form.amount };
  if (action === 'payment') return { ...base, worker_id: Number(form.worker_id), earning_ids: form.earning_ids.map(Number).sort((a,b) => a-b), paid_on: form.paid_on,
    method: form.method, reference: form.reference, already_paid: Boolean(form.already_paid) };
  if (action === 'correct_payment') return { ...base, id: Number(form.id), kind: form.kind, ...(form.kind === 'record_error_no_payment' ? { confirm_no_payment_made: Boolean(form.confirm_no_payment_made) } : {}) };
  throw new Error('Unsupported incentive action.');
}

export function ratePreview(rate, credits = 3) {
  if (!/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,2})?$/.test(rate)) return 0;
  const [whole, fraction = ''] = rate.split('.');
  return (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * credits;
}
