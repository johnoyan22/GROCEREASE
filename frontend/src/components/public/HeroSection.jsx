import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import GuestStoreLocation from '../location/GuestStoreLocation';
import herobg from '../../assets/images/herobg.png';

export default function HeroSection() {
  return <section id="products" aria-label="Shop with GrocerEase" className="mx-auto mt-5 grid max-w-7xl gap-3 rounded-2xl bg-yellow-50 sm:mt-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
    <div className="min-w-0 rounded-2xl bg-cover bg-center bg-no-repeat px-5 py-8 sm:px-8 sm:py-12 lg:px-12" style={{ backgroundImage: `url(${herobg})` }}>
      <h1 className="text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">Smart Grocery<br /><span className="text-red-500">Shopping,</span><br /><span className="text-green-900">Made Easy.</span></h1>
      <p className="mt-4 max-w-lg text-base leading-relaxed text-green-900">Shop your groceries online, get AI-powered recommendations, and pick up in-store with ease.</p>
      <div className="mt-6 flex flex-col gap-3 font-semibold min-[400px]:flex-row sm:mt-8"><Link to="/login" className="flex min-h-12 items-center justify-center rounded-xl bg-red-500 px-5 py-3 text-center text-white hover:bg-red-600">Start Shopping</Link><Link to="/login" className="flex min-h-12 items-center justify-center rounded-xl border border-green-900 bg-white px-5 py-3 text-center text-green-800 hover:bg-green-50">View Orders</Link></div>
    </div>
    <div className="m-3 min-w-0 rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-900 text-white"><MapPin className="h-5 w-5" aria-hidden="true" /></span><div className="min-w-0"><h2 className="text-2xl font-bold text-green-900">Shop Near You.</h2><p className="mt-1 text-sm leading-relaxed text-gray-600">Set your location for a nearby pickup store.</p></div></div>
      <div className="mt-4"><GuestStoreLocation /></div>
    </div>
  </section>;
}
