import { useEffect, useState } from 'react';
import RegistrationPolicyDialog from '../Shoppers/RegistrationPolicyDialog';
import { getRegistrationPolicies } from '../../services/api';
import { LandingBrand, LandingSectionLinks } from './Navbar';

const link = 'inline-flex min-h-11 w-fit items-center rounded-sm text-sm font-semibold text-green-900 hover:underline';

export default function LandingFooter() {
  const [kind, setKind] = useState(null);
  const [policies, setPolicies] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const policyOpen = kind !== null;

  useEffect(() => {
    if (!policyOpen) return;
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    getRegistrationPolicies({ signal: controller.signal }).then(result => {
      if (!active) return;
      if (!result.terms_version || !result.privacy_version ||
          !['maximum_centavos', 'temporary_threshold', 'temporary_days', 'permanent_threshold'].every(field => Number.isSafeInteger(result.cop?.[field]))) {
        throw new Error('The current policies are unavailable.');
      }
      setPolicies(result);
    }).catch(failure => {
      if (active) setError(failure.name === 'AbortError' ? 'The policy request timed out.' : failure.message || 'The current policies are unavailable.');
    }).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [policyOpen, revision]);

  function open(kind) {
    setPolicies(null);
    setError('');
    setKind(kind);
  }

  return <footer className="border-t border-green-100 bg-[#f5f9f3]">
    <div className="mx-auto grid max-w-7xl gap-x-8 gap-y-4 px-4 py-6 sm:px-6 md:grid-cols-[minmax(0,2fr)_1fr_1fr] md:items-start md:py-8">
      <div>
        <LandingBrand />
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-gray-600">Shop online, get grocery recommendations and schedule pickup at your supermarket.</p>
      </div>
      <nav aria-label="Footer navigation" className="grid grid-cols-2 gap-x-4 md:grid-cols-1">
        <LandingSectionLinks className={link} />
      </nav>
      <div className="flex flex-wrap gap-x-5 md:flex-col">
        <button type="button" aria-haspopup="dialog" className={link} onClick={() => open('terms')}>Terms and Conditions</button>
        <button type="button" aria-haspopup="dialog" className={link} onClick={() => open('privacy')}>Privacy Policy</button>
      </div>
    </div>
    {kind && <RegistrationPolicyDialog kind={kind} policies={policies} loading={!policies && !error} error={error}
      onRetry={() => { setError(''); setRevision(current => current + 1); }} onClose={() => setKind(null)} />}
  </footer>;
}
