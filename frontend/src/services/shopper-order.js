import { orderStatusLabels } from './operational-status.js';

export const shopperStages = Object.values(orderStatusLabels).slice(0, 4);
export function shopperOrderState(order) {
  if (order.status === 'canceled') return {label:orderStatusLabels.canceled,step:null,tone:'closed'};
  if (order.claim_status === 'no_show') return {label:'No-show',step:null,tone:'attention'};
  if (order.claim_status === 'unclaimed_pending_resolution') return {label:'Unclaimed',step:null,tone:'attention'};
  if (order.pickup_schedule_review_required) return {label:'Pickup schedule review',step:null,tone:'attention'};
  if (order.payment_method === 'digital' && order.payment_status !== 'paid') return {label:'Payment pending',step:0,tone:'attention'};
  const step = ['waiting','preparing','ready_for_pickup','completed'].indexOf(order.status);
  return step < 0 ? {label:'Status unavailable',step:null,tone:'attention'} : {label:shopperStages[step],step,tone:'normal'};
}
