import { operationalStatus } from '../services/operational-status';

const tones = {
  red: 'bg-red-100 text-red-900',
  green: 'bg-green-100 text-green-900',
  amber: 'bg-amber-100 text-amber-900',
  blue: 'bg-blue-100 text-blue-900',
  neutral: 'bg-gray-100 text-gray-800',
};

export default function StatusBadge({ status, label }) {
  const [defaultLabel, tone] = operationalStatus(status);
  return <span className={'inline-block max-w-full rounded-full px-2.5 py-1 text-xs font-semibold ' + tones[tone]}>{label ?? defaultLabel}</span>;
}
