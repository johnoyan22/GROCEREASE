import { ArrowRight, CalendarCheck, ShoppingBasket, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import pickupIllustration from '../../assets/images/about-grocerease.webp';

const steps = [
  { icon: ShoppingBasket, title: 'Select Your Groceries', description: 'Choose your supermarket and add your favorite grocery items to your cart.' },
  { icon: CalendarCheck, title: 'Checkout', description: 'Review your order, choose your payment method and schedule your pickup.' },
  { icon: ShoppingBag, title: 'Pick Up', description: 'Collect your prepared groceries at your selected supermarket.' },
];

export function HowItWorks() {
  return <section id="how-it-works" tabIndex={-1} aria-labelledby="landing-steps-title" className="landing-section rounded-3xl border border-green-100 bg-[#f5f9f3] px-5 py-7 sm:px-8 sm:py-9">
    <header className="text-center">
      <h2 id="landing-steps-title" className="text-2xl font-bold tracking-tight text-green-900 sm:text-3xl">Groceries in 3 Easy Steps</h2>
      <p className="mt-2 text-sm leading-relaxed text-gray-600 sm:text-base">Less time in line. More time for what matters.</p>
    </header>
    <ol className="mt-6 grid gap-5 sm:grid-cols-3 sm:gap-8">
      {steps.map(({ icon: Icon, title, description }, index) => <li key={title} className="relative flex gap-3 sm:block sm:text-center">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-100 text-green-800 sm:h-12 sm:w-12">
          <Icon size={22} aria-hidden="true" />
        </span>
        <div className="sm:mt-3">
          <h3 className="font-bold text-green-900"><span className="mr-2 text-sm font-semibold text-red-700" aria-hidden="true">0{index + 1}</span>{title}</h3>
          <p className="mx-auto mt-1 max-w-64 text-sm leading-relaxed text-gray-600">{description}</p>
        </div>
        {index < steps.length - 1 && <ArrowRight aria-hidden="true" size={18} className="absolute top-4 -right-6 hidden text-green-700/40 sm:block" />}
      </li>)}
    </ol>
  </section>;
}

export function AboutGrocerEase() {
  return <section id="about" tabIndex={-1} aria-labelledby="landing-about-title" className="landing-section grid items-center gap-6 lg:grid-cols-2 lg:gap-12">
    <img src={pickupIllustration} alt="A shopper with her phone and a worker handing over a GrocerEase grocery bag at the pickup counter" width="1440" height="810" loading="lazy" decoding="async" className="h-auto w-full rounded-2xl border border-green-100" />
    <div className="max-w-xl">
      <p className="text-xs font-bold tracking-widest text-green-800">ABOUT GROCEREASE</p>
      <h2 id="landing-about-title" className="mt-2 text-2xl font-bold tracking-tight text-green-900 sm:text-3xl">Making Grocery Shopping Easier</h2>
      <p className="mt-3 leading-relaxed text-gray-700">GrocerEase is an AI-powered grocery assistance system designed to make grocery shopping more convenient. It allows shoppers to browse products, receive grocery recommendations, place orders and schedule in-store pickup while helping supermarkets manage inventory and order preparation.</p>
      <p className="mt-3 font-semibold text-green-900">Shop at your convenience. Pick up when you're ready.</p>
      <Link to="/login" className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-red-500 px-5 py-2 font-semibold text-white hover:bg-red-600">Start Shopping</Link>
    </div>
  </section>;
}
