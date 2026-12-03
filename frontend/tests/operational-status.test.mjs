import assert from 'node:assert/strict';
import { test } from 'node:test';
import { operationalStatus } from '../src/services/operational-status.js';

test('operational statuses keep readable labels and the requested color groups', () => {
  const expected = {
    canceled: ['Cancelled', 'red'],
    failed_attempt: ['Payment failed', 'red'],
    rejected: ['Rejected', 'red'],
    low_stock: ['Low stock', 'red'],
    out_of_stock: ['Out of stock', 'red'],
    completed: ['Completed', 'green'],
    paid: ['Paid', 'green'],
    successful: ['Successful', 'green'],
    approved: ['Approved', 'green'],
    waiting: ['Waiting', 'amber'],
    preparing: ['Preparing', 'amber'],
    pending_approval: ['Pending approval', 'amber'],
    awaiting_confirmation: ['Awaiting payment confirmation', 'amber'],
    ready_for_pickup: ['Ready for pickup', 'blue'],
    unpaid: ['Unpaid', 'neutral'],
    inactive: ['Inactive', 'neutral'],
    archived: ['Archived', 'neutral'],
    unrecognized_status: ['Unrecognized status', 'neutral'],
  };
  for (const [status, display] of Object.entries(expected)) assert.deepEqual(operationalStatus(status), display);
  assert.deepEqual(operationalStatus(undefined), ['Unknown', 'neutral']);
});
