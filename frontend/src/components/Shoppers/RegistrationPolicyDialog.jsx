import { useEffect, useId, useRef } from 'react';
import { formatCentavos } from '../../services/money';

function Terms({ cop }) {
  return <>
    <section><h3>Accounts</h3><p>Provide accurate registration information, verify your email, and keep your password and pickup code private. Review the store, items, quantities, pickup window, payment method, and total before placing an order.</p></section>
    <section><h3>Product availability and substitutions</h3><p>Prices and availability can change before submission. The system checks stock when you place an order. If an item becomes unavailable during preparation, the store may offer a same-price substitute. Review the offer in My Orders and choose Accept or Decline. Unresolved items block pickup.</p></section>
    <section><h3>Pickup scheduling</h3><p>Choose an available pickup window in Philippine time. Store hours, closures, and capacity affect availability. The store may need to review an existing pickup schedule after hours change. Bring your pickup code when the order is ready.</p></section>
    <section><h3>Cash on Pickup and no-shows</h3>
      <p>{cop.enabled ? 'Cash on Pickup is currently enabled for eligible shoppers.' : 'Cash on Pickup is currently disabled.'} The current maximum is <strong>{formatCentavos(cop.maximum_centavos)}</strong> per order, including applicable charges. The Admin can update the limit, eligibility rules, and no-show thresholds. Checkout applies the current policy, and accepted orders retain their policy details.</p>
      <p>Missing the claiming deadline for an eligible unpaid Cash on Pickup order that was ready in time may count as a no-show. Under the current policy, {cop.temporary_threshold} qualifying no-shows in a policy cycle can restrict Cash on Pickup for {cop.temporary_days} days. At {cop.permanent_threshold}, the restriction can continue until an Admin restores access. These restrictions apply to Cash on Pickup. Store shortages are handled through store resolution.</p>
    </section>
    <section><h3>Cancellations and refund review</h3><p>You can request cancellation for an unpaid Waiting order while its reservation is active. Digital cancellation may depend on the payment provider closing the session. Contact the assigned store for a paid order or a preparation issue. A refund review records a request for review. Any actual refund must be verified separately.</p></section>
    <section><h3>Digital payment</h3><p>Available methods depend on the store and its configured provider. The defense build uses hosted Xendit Test Mode where enabled. Enter payment details only on the provider’s page. An order becomes Paid after GrocerEase verifies the payment evidence. Test Mode uses simulated payment.</p></section>
    <section><h3>AI recommendations</h3><p>AI suggestions may be incomplete or inaccurate. Check ingredients, allergens, pack sizes, prices, and availability before ordering. Recommendations cannot approve a substitution or place an order for you.</p></section>
    <section><h3>Privacy and policy updates</h3><p>Read the separate Privacy Policy for information about account data and optional features. Registration shows the current policy versions. Shop using the rules shown at checkout.</p></section>
  </>;
}

function PrivacyPolicy({ contact }) {
  return <>
    <section><h3>Account and session data</h3><p>GrocerEase uses your name, email, mobile number, optional address, password hash, verification status, and agreement record to create, secure, and administer your account. The email service delivers verification messages. Session cookies keep you signed in and help protect account actions.</p></section>
    <section><h3>Orders and authorized access</h3><p>GrocerEase records your store, order items and amounts, pickup choices, substitutions, supported payment status and references, pickup verification, cancellations, and COP review records. Authorized staff at the store fulfilling your order use the information needed to prepare and release it or review problems. Authorized administrators manage accounts and review relevant records and reports.</p></section>
    <section><h3>Payment data</h3><p>Your preferred method is stored as a choice. When you use digital checkout, the configured provider receives the order and test payment information needed for its hosted session. Card and wallet details and any provider verification codes are entered on that provider’s page. GrocerEase keeps the order references and verification evidence used to reconcile the transaction.</p></section>
    <section><h3>Optional location, AI, and notifications</h3><p>If you choose nearby discovery, GrocerEase uses the location you share to find registered stores. The map loads tiles from a map service. If you use AI assistance, your query and relevant product context may be sent to Gemini when configured. GrocerEase briefly caches request preferences and product suggestions for follow-up. A photo is sent only after you agree to send it for that request. GrocerEase does not retain the submitted AI photo as an app record.</p><p>Optional push alerts use a browser subscription to deliver order updates. You can disable them in Shopper Settings. Your browser may retain your cart during the session. The installed app stores public offline assets on the device.</p></section>
    <section><h3>Retention and privacy requests</h3><p>Account, order, and audit records support app operations, pickup and payment review, and accountability. Saved report previews expire under the application’s retention rules. For information about retention, requests to access or correct your data, or a privacy concern, contact {contact ? <span className="break-all">{contact}</span> : 'the GrocerEase project team through the channel that provided your access'}.</p></section>
    <section><h3>Policy updates</h3><p>The version shown here identifies the notice used at registration. Check this notice for updates to the app’s data processing.</p><a href="https://privacy.gov.ph/data-subject-rights/" className="font-semibold text-green-800 underline" target="_blank" rel="noreferrer">National Privacy Commission data subject rights</a></section>
  </>;
}

export default function RegistrationPolicyDialog({ kind, policies, loading, error, onRetry, onClose }) {
  const ref = useRef(null);
  const titleId = useId();
  const terms = kind === 'terms';
  const title = terms ? 'Terms of Service' : 'Privacy Policy';
  const version = terms ? policies?.terms_version : policies?.privacy_version;
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    return () => { dialog.close(); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);

  return <dialog ref={ref} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 shadow-xl backdrop:bg-black/40 sm:p-6">
    <header className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
      <div><h2 id={titleId} className="text-lg font-bold">{title}</h2>{version && <p className="mt-1 text-xs text-gray-600">Version {version}</p>}</div>
      <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-gray-300 px-3 text-sm focus-visible:outline-2 focus-visible:outline-green-700">Close</button>
    </header>
    {terms && !policies && (loading ? <p role="status" className="mt-3 text-sm">Loading current Cash on Pickup rules…</p>
      : <p role="alert" className="mt-3 text-sm text-red-700">{error} <button type="button" onClick={onRetry} className="underline">Retry</button></p>)}
    <div className="mt-4 space-y-4 text-sm leading-relaxed text-gray-700 [&_h3]:mb-1 [&_h3]:font-semibold [&_h3]:text-gray-900 [&_p+p]:mt-2">
      {terms ? policies && <Terms cop={policies.cop} /> : <PrivacyPolicy contact={policies?.privacy_contact} />}
    </div>
  </dialog>;
}
