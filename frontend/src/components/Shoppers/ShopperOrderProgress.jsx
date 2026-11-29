import { Clock, CookingPot, ShoppingBag, CheckCircle2, CircleAlert, CircleX } from 'lucide-react';
import { shopperOrderState, shopperStages } from '../../services/shopper-order';
const icons = [Clock,CookingPot,ShoppingBag,CheckCircle2];
export default function ShopperOrderProgress({ order }) {
  const state = shopperOrderState(order), Icon = state.tone === 'closed' ? CircleX : state.step === null ? CircleAlert : icons[state.step];
  return <div className="my-4" aria-live="polite" aria-atomic="true">
    <p className={'flex items-center gap-2 text-lg font-bold '+(state.tone === 'normal' ? 'text-green-800' : state.tone === 'closed' ? 'text-gray-700' : 'text-amber-900')}><Icon size={22} aria-hidden="true" />{state.label}</p>
    {state.step !== null && <ol aria-label="Order progress" className="mt-4 grid grid-cols-4 gap-1">{shopperStages.map((name,index)=>{const StepIcon=icons[index];return <li key={name} aria-current={index===state.step?'step':undefined} className={'flex min-w-0 flex-col items-center gap-2 border-t-2 pt-2 text-center text-xs transition-colors duration-200 motion-reduce:transition-none '+(index<=state.step?'border-green-700 text-green-800':'border-gray-200 text-gray-500')}><StepIcon size={18} aria-hidden="true" /><span>{name}</span><span className="sr-only">{index===state.step?'Current stage':index<state.step?'Finished stage':'Not reached'}</span></li>;})}</ol>}
  </div>;
}
