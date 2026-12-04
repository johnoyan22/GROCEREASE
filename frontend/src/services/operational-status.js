export const orderStatusLabels = {
  waiting: 'Waiting',
  preparing: 'Preparing',
  ready_for_pickup: 'Ready for pickup',
  completed: 'Completed',
  canceled: 'Cancelled',
};

const statuses = {
  waiting: [orderStatusLabels.waiting, 'amber'],
  preparing: [orderStatusLabels.preparing, 'amber'],
  ready_for_pickup: [orderStatusLabels.ready_for_pickup, 'blue'],
  completed: [orderStatusLabels.completed, 'green'],
  canceled: [orderStatusLabels.canceled, 'red'],
  cancelled: [orderStatusLabels.canceled, 'red'],
  unpaid: ['Unpaid', 'neutral'],
  paid: ['Paid', 'green'],
  partial: ['Partially paid', 'amber'],
  overdue: ['Overdue', 'amber'],
  voided: ['Voided', 'neutral'],
  successful: ['Successful', 'green'],
  succeeded: ['Successful', 'green'],
  failed_attempt: ['Payment failed', 'red'],
  failed: ['Payment failed', 'red'],
  approved: ['Approved', 'green'],
  verified: ['Verified', 'green'],
  resolved: ['Resolved', 'green'],
  rejected: ['Rejected', 'red'],
  pending_approval: ['Pending approval', 'amber'],
  pending: ['Pending', 'amber'],
  pending_payment: ['Awaiting payment confirmation', 'amber'],
  awaiting_confirmation: ['Awaiting payment confirmation', 'amber'],
  awaiting_webhook: ['Awaiting payment confirmation', 'amber'],
  reconciliation_required: ['Awaiting payment confirmation', 'amber'],
  low_stock: ['Low stock', 'red'],
  out_of_stock: ['Out of stock', 'red'],
  in_stock: ['In stock', 'green'],
  active: ['Active', 'green'],
  inactive: ['Inactive', 'neutral'],
  archived: ['Archived', 'neutral'],
  expired: ['Expired', 'red'],
  on_hold: ['On hold', 'amber'],
  pending_review: ['Pending review', 'amber'],
  saleable: ['Saleable', 'green'],
};

export function operationalStatus(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (Object.hasOwn(statuses, key)) return statuses[key];
  const label = key.replaceAll('_', ' ');
  return [label ? label[0].toUpperCase() + label.slice(1) : 'Unknown', 'neutral'];
}
