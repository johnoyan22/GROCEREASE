import { useId, useState } from 'react';
import { User, Lock, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { changeShopperPassword, updateShopperPaymentPreference } from '../../services/api';

import { paymentChoices } from '../../services/payments';
import ShopperPushSetting from './ShopperPushSetting';

export default function ShopperSettings({ user, onUserUpdated, onEditProfile }) {
  const fullName = [user?.profile?.first_name, user?.profile?.last_name].filter(Boolean).join(' ');
  const navigate = useNavigate();
  const group = useId();
  const [preference, setPreference] = useState(user?.preferred_payment_method ?? 'cash_on_pickup');
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentResult, setPaymentResult] = useState(null);

  async function savePreference(event) {
    event.preventDefault();
    if (paymentSaving) return;
    setPaymentSaving(true);
    setPaymentResult(null);
    try {
      const saved = await updateShopperPaymentPreference(preference);
      onUserUpdated(current => ({ ...current, ...saved }));
      setPaymentResult({ message: 'Preferred payment method saved.' });
    } catch (failure) {
      setPaymentResult({ message: failure.message, error: true });
    } finally { setPaymentSaving(false); }
  }

const [showPasswordForm, setShowPasswordForm] = useState(false);
const [currentPassword, setCurrentPassword] = useState('');
const [newPassword, setNewPassword] = useState('');
const [confirmPassword, setConfirmPassword] = useState('');
const [isChangingPassword, setIsChangingPassword] = useState(false);
const [passwordError, setPasswordError] = useState('');

const [passwordInputType, setPasswordInputType] = useState('password');
const [isChecked, setIsChecked] = useState(false);

function togglePasswordVisibility(event) {
  const checked = event.target.checked;

  setIsChecked(checked);

  if (checked) {
    setPasswordInputType('text');
  } else {
    setPasswordInputType('password');
  }
}

const [passwordSuccess, setPasswordSuccess] = useState('');

function clearPasswordFields() {
  setCurrentPassword('');
  setNewPassword('');
  setConfirmPassword('');

  setIsChecked(false);
  setPasswordInputType('password');
}



function openPasswordForm() {
  clearPasswordFields();
  setPasswordError('');
  setPasswordSuccess('');
  setShowPasswordForm(true);
}

function cancelPasswordChange() {
  if (isChangingPassword) {
    return;
  }

  clearPasswordFields();
  setPasswordError('');
  setShowPasswordForm(false);
}

function handleCurrentPasswordChange(event) {
  setCurrentPassword(event.target.value);
  setPasswordError('');
}

function handleNewPasswordChange(event) {
  setNewPassword(event.target.value);
  setPasswordError('');
}

function handleConfirmPasswordChange(event) {
  setConfirmPassword(event.target.value);
  setPasswordError('');
}

async function handlePasswordSubmit(event) {
  event.preventDefault();

  if (isChangingPassword) {
    return;
  }

  setPasswordError('');
  setPasswordSuccess('');

  if (newPassword !== confirmPassword) {
    setPasswordError('The new passwords do not match.');
    return;
  }

  setIsChangingPassword(true);

  try {
    const result = await changeShopperPassword({
      current_password: currentPassword,
      password: newPassword,
      password_confirmation: confirmPassword,
    });

    clearPasswordFields();
    setShowPasswordForm(false);
    setPasswordSuccess(result.message);
  } catch (error) {
    if (error.status === 401) {
      clearPasswordFields();
      navigate('/login', { replace: true });
      return;
    }

    if (error.status === 422) {
      setPasswordError(error.message);
    } else if (error.status === 419) {
      setPasswordError(
        'Your security session expired. Refresh the page and try again.'
      );
    } else if (error.status === 403) {
      setPasswordError(
        'You cannot change this password right now. Refresh the page to check your account.'
      );
    } else if (error.status === 429) {
      setPasswordError(
        'Too many attempts. Please wait one minute before trying again.'
      );
    } else {
      setPasswordError(
        'Could not confirm the change. Check your connection. If you submitted a change, try signing in with the new password before repeating it.'
      );
    }
  } finally {
    setIsChangingPassword(false);
  }
}

  return (
    <div className="flex-1 bg-white min-h-full p-4 sm:p-6 font-sans">
      {/* Page Title Header */}
      <div className="mb-6">
        <h1 className="text-sm font-bold text-black">Settings</h1>
      </div>

      <div className="max-w-5xl space-y-4">
        {/* Top Row Grid */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          
          {/* 1. Account & Security Card */}
          <div className="border border-gray-300 rounded-xl p-4 bg-white">
            <div className="flex items-center gap-2 mb-4">
              <div className="p-1.5 bg-emerald-100 rounded-full text-emerald-800">
                <User className="w-4 h-4" />
              </div>
              <h2 className="text-xs font-bold text-black">Account & Security</h2>
            </div>

            <button type="button" onClick={onEditProfile} className="mb-3 min-h-10 text-sm font-semibold text-green-800 underline">Edit profile</button>
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-gray-200">
                <div className="flex items-center gap-2 text-gray-700">
                  <User className="w-4 h-4 text-gray-500" />
                  <span>Full Name</span>
                </div>
                <span className="font-semibold text-black min-w-0 max-w-full text-right [overflow-wrap:anywhere]">
                  {fullName || 'Not provided'}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-gray-200">
                <div className="flex items-center gap-2 text-gray-700">
                  <Mail className="w-4 h-4 text-gray-500" />
                  <span>Email Address</span>
                </div>
                <span className="font-semibold text-black text-right break-all">
                  {user?.email || 'Not provided'}
                </span>
              </div>

              <div className='pb-3 border-b border-gray-200'>
                <div className='flex flex-wrap items-center justify-between gap-3'>
                  <div className='flex items-center gap-2 text-gray-700'>
                    <Lock className='w-4 h-4 text-gray-500'/>
                    <span>Change Password</span>
                  </div>
                </div>

                <button type='button' onClick={openPasswordForm} disabled={showPasswordForm}
                  className='text-[11px] font-semibold text-[#006e00] disabled:opacity-50'>
                    Change 
                </button>
              </div>

              {passwordError && (
                <p role='alert' className='mt-3 text-red-700'>
                  {passwordError}
                </p>
              )}

              {passwordSuccess && (
                <p role="status" className="mt-3 text-green-700">
                  {passwordSuccess}
                </p>
              )}

              {showPasswordForm && (
                <form onSubmit={handlePasswordSubmit} className='mt-4'>
                  <fieldset disabled={isChangingPassword} className='space-y-3'>
                    <legend className='sr-only'>Change your password</legend>

                    <div>
                      <label htmlFor='current-password' className='block mb-1'>Current password</label>
                      <input id='current-password'
                        name='current_password'
                        type={passwordInputType}
                        autoComplete='current-password'
                        value={currentPassword}
                        onChange={handleCurrentPasswordChange}
                        required
                        className='w-full rounded-lg border border-gray-300 px-3 py-2'
                        />
                    </div>

                    <div>
                      <label htmlFor="new-password" className="block mb-1">
                        New password
                      </label>
                      <input id="new-password"
                        name="password"
                        type={passwordInputType}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={handleNewPasswordChange}
                        required
                        minLength={8}
                        maxLength={72}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2"
                      />
                    </div>

                    <div>
                      <label htmlFor="confirm-password" className="block mb-1">
                        Confirm new password
                      </label>
                      <input id="confirm-password"
                        name="password_confirmation"
                        type={passwordInputType}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={handleConfirmPasswordChange}
                        required
                        minLength={8}
                        maxLength={72}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#006e00]">
                         <input 
                          type="checkbox" 
                          checked={isChecked}
                          onChange={togglePasswordVisibility} 
                          className=''
                        />
                      {passwordInputType === 'password' && (
                        <span>Show all passwords</span>
                      )}

                      {passwordInputType === 'text' && (
                        <span>Hide all passwords</span>
                      )}
                    </label>
                   
                    <p className="text-gray-500"> Use at least 8 characters.</p>

                    <div className="flex justify-end gap-3">
                      <button type="button" onClick={cancelPasswordChange} className="rounded-lg border border-gray-300 px-3 py-2">
                        Cancel
                      </button>

                      <button type="submit" className="rounded-lg bg-[#006e00] px-3 py-2 text-white">
                        {isChangingPassword && <span>Saving...</span>}
                        {!isChangingPassword && <span>Save password</span>}
                      </button>
                    </div>
                  </fieldset>
                </form>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                <div className="flex items-center gap-2 text-gray-700">
                  <Mail className="w-4 h-4 text-gray-500" />
                  <span>Email Verification</span>
                </div>
                <span
                  className={`border text-[10px] font-bold px-2 py-0.5 rounded ${
                    user?.email_verified_at
                      ? 'border-green-600 text-[#006e00]'
                      : 'border-amber-500 text-amber-700'
                  }`}
                >
                  {user?.email_verified_at ? 'Verified' : 'Not verified'}
                </span>
              </div>
            </div>
          </div>

          <form onSubmit={savePreference} className="h-fit space-y-3 rounded-xl border border-gray-300 bg-white p-4">
            <fieldset disabled={paymentSaving} className="space-y-2">
              <legend className="mb-2 text-sm font-bold">Preferred payment method</legend>
              {paymentChoices.map(([value, label]) => <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-gray-200 p-3 text-sm has-checked:border-green-700 has-checked:bg-green-50">
                <input type="radio" className="accent-green-700" name={group} checked={preference === value} onChange={() => setPreference(value)} />{label}
              </label>)}
            </fieldset>
            <button type="submit" disabled={paymentSaving || preference === (user?.preferred_payment_method ?? 'cash_on_pickup')} className="min-h-11 rounded-lg bg-green-700 px-4 text-sm font-semibold text-white disabled:opacity-50">Save payment preference</button>
            {paymentResult && <p role={paymentResult.error ? 'alert' : 'status'} className={paymentResult.error ? 'text-sm text-red-700' : 'text-sm text-green-800'}>{paymentResult.message}</p>}
          </form>
        </div>
        <ShopperPushSetting />
      </div>
    </div>
  );
}
