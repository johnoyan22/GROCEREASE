import { useEffect, useState } from 'react';
import { User, Mail, Lock, Phone, MapPin } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { getRegistrationPolicies, register } from '../../services/api';
import RegistrationPolicyDialog from './RegistrationPolicyDialog';

function RegisterForm() {
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phoneNumber: '',
    address: '',
    password: '',
    confirmPassword: '',
    agreeToTerms: false,
  });

  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [policies, setPolicies] = useState(null);
  const [policyError, setPolicyError] = useState('');
  const [policyRevision, setPolicyRevision] = useState(0);
  const [openPolicy, setOpenPolicy] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const controller = new AbortController();
    getRegistrationPolicies({ signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (!result.terms_version || !result.privacy_version ||
        !['maximum_centavos', 'temporary_threshold', 'temporary_days', 'permanent_threshold'].every(field => Number.isSafeInteger(result.cop?.[field]))) {
        throw new Error('The current registration policies are unavailable.');
      }
      setPolicies(result);
    }).catch(error => { if (!controller.signal.aborted) setPolicyError(error.message); });
    return () => controller.abort();
  }, [policyRevision]);

  function reloadPolicies() {
    setPolicies(null);
    setPolicyError('');
    setPolicyRevision(revision => revision + 1);
    setFormData(current => ({ ...current, agreeToTerms: false }));
  }

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleRegister = async (e) => {
    e.preventDefault();

    if (isSubmitting || !policies || !formData.agreeToTerms) {
      return;
    }

    setErrorMessage('');

    if (formData.password !== formData.confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await register({
        first_name: formData.firstName.trim(),
        last_name: formData.lastName.trim(),
        email: formData.email.trim(),
        phone_number: formData.phoneNumber.trim(),
        address: formData.address.trim() || null,
        password: formData.password,
        password_confirmation: formData.confirmPassword,
        agree_to_terms: formData.agreeToTerms,
        terms_version: policies.terms_version,
        privacy_version: policies.privacy_version,
      });

      navigate('/verify-email', {
        replace: true,
        state: {
          registration: {
            email: response.user.email,
            verificationEmailSent: response.verification_email_sent,
          },
        },
      });
    } catch (error) {
      if (error.errors?.terms_version || error.errors?.privacy_version) reloadPolicies();
      setErrorMessage(
        error.message || 'Registration failed. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };
  return (
    <div className="min-w-0 w-full border border-gray-300 rounded-2xl p-5 sm:p-8 lg:p-10 flex flex-col justify-between bg-white">
      <div>
        <h1 className="text-2xl font-black sm:text-3xl text-center text-black tracking-tight mb-2">
          Create Your Account
        </h1>
      <p className="text-xs font-medium text-center text-gray-500 mb-8">
        Create your account, then sign in to verify your email.
      </p>

        {errorMessage && (
          <div role="alert" className="mb-4 text-center text-xs font-semibold text-red-600 bg-red-50 border border-red-200 py-2 px-3 rounded-md">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleRegister} className="space-y-4">
         {/* First and Last Name */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="firstName"
              className="block text-xs font-bold text-black mb-1.5"
            >
              First Name
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
              <input
                id="firstName"
                autoComplete="given-name"
                type="text"
                name="firstName"
                placeholder="First name"
                value={formData.firstName}
                onChange={handleChange}
                className="w-full pl-10 pr-4 py-2.5 text-base sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-[#006e00] text-gray-800 placeholder-gray-400"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="lastName"
              className="block text-xs font-bold text-black mb-1.5"
            >
              Last Name
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
              <input
                id="lastName"
                autoComplete="family-name"
                type="text"
                name="lastName"
                placeholder="Last name"
                value={formData.lastName}
                onChange={handleChange}
                className="w-full pl-10 pr-4 py-2.5 text-base sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-[#006e00] text-gray-800 placeholder-gray-400"
                required
              />
            </div>
          </div>
        </div>

          {/* Email Address */}
          <div>
            <label htmlFor="register-email" className="block text-sm font-bold text-black mb-1.5">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
              <input
                type="email"
                id="register-email"
                autoComplete="email"
                name="email"
                placeholder="Enter your email"
                value={formData.email}
                onChange={handleChange}
                className="w-full pl-10 pr-4 py-2.5 text-base sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-[#006e00] text-gray-800 placeholder-gray-400"
                required
              />
            </div>
          </div>

          {/* Phone Number */}
          <div>
            <label htmlFor="register-phoneNumber" className="block text-sm font-bold text-black mb-1.5">Phone Number</label>
            <div className="relative">
              <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
              <input
                type="tel"
                id="register-phoneNumber"
                autoComplete="tel"
                name="phoneNumber"
                placeholder="09XXXXXXXXX"
                value={formData.phoneNumber}
                onChange={handleChange}
                className="w-full pl-10 pr-4 py-2.5 text-base sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-[#006e00] text-gray-800 placeholder-gray-400"
                required
              />
            </div>
          </div>

          {/* Address (optional) */}
          <div>
            <label htmlFor="register-address" className="block text-sm font-bold text-black mb-1.5">Address <span className="text-gray-400 font-normal">(optional)</span></label>
            <div className="relative">
              <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
              <input
                type="text"
                id="register-address"
                autoComplete="street-address"
                name="address"
                placeholder="Enter your address"
                value={formData.address}
                onChange={handleChange}
                className="w-full pl-10 pr-4 py-2.5 text-base sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-[#006e00] text-gray-800 placeholder-gray-400"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label htmlFor="register-password" className="block text-sm font-bold text-black mb-1.5">Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
              <input
                type="password"
                id="register-password"
                autoComplete="new-password"
                name="password"
                placeholder="Create your password"
                value={formData.password}
                onChange={handleChange}
                className="w-full pl-10 pr-4 py-2.5 text-base sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-[#006e00] text-gray-800 placeholder-gray-400"
                required
              />
            </div>
          </div>

          {/* Confirm Password */}
          <div>
            <label htmlFor="register-confirmPassword" className="block text-sm font-bold text-black mb-1.5">Confirm Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
              <input
                type="password"
                id="register-confirmPassword"
                autoComplete="new-password"
                name="confirmPassword"
                placeholder="Confirm your password"
                value={formData.confirmPassword}
                onChange={handleChange}
                className="w-full pl-10 pr-4 py-2.5 text-base sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-[#006e00] text-gray-800 placeholder-gray-400"
                required
              />
            </div>
          </div>

          {/* Terms Checkbox */}
          <div className="flex items-start gap-2 pt-1">
            <input
              type="checkbox"
              name="agreeToTerms"
              id="terms"
              checked={formData.agreeToTerms}
              disabled={!policies}
              onChange={handleChange}
              className="mt-1 h-4 w-4 shrink-0 accent-[#006e00] rounded border-gray-300"
              required
            />
            <label htmlFor="terms" className="text-sm text-gray-700">I agree to the Terms of Service and acknowledge the Privacy Policy.</label>
          </div>
          <div className="flex flex-wrap gap-x-4 text-sm font-semibold text-green-800">
            <button type="button" aria-haspopup="dialog" onClick={() => setOpenPolicy('terms')} className="min-h-9 underline focus-visible:outline-2">Terms of Service</button>
            <button type="button" aria-haspopup="dialog" onClick={() => setOpenPolicy('privacy')} className="min-h-9 underline focus-visible:outline-2">Privacy Policy</button>
          </div>
          {!policies && (policyError ? <p role="alert" className="text-sm text-red-700">{policyError} <button type="button" onClick={reloadPolicies} className="underline">Retry policies</button></p>
            : <p role="status" className="text-sm text-gray-600">Loading current registration policies…</p>)}

          {/* Submit Button */}
          <button
            disabled={isSubmitting || !policies}
            type="submit"
            className="w-full bg-[#006e00] hover:bg-[#005400] text-white font-bold py-3 px-4 rounded-lg transition duration-150 text-xs shadow-sm mt-2 disabled:opacity-60"
          >
            {isSubmitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>
      </div>

      <div>
        <p className="text-center text-xs text-gray-600 mt-4">
          Already have an account? <Link to="/login" className="text-[#006e00] font-bold hover:underline">Login</Link>
        </p>
      </div>
      {openPolicy && <RegistrationPolicyDialog kind={openPolicy} policies={policies} loading={!policyError} error={policyError} onRetry={reloadPolicies} onClose={() => setOpenPolicy(null)} />}
    </div>
  );
}

export default RegisterForm;
