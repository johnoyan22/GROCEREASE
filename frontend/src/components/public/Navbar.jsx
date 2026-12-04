import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import Logo from '../../assets/images/Logo.png';

const sections = [['home', 'Home'], ['how-it-works', 'How It Works'], ['categories', 'Categories'], ['about', 'About']];

export function LandingBrand() {
  return <a href="#home" aria-label="GrocerEase home" className="inline-flex w-fit shrink-0 items-center gap-1 text-xl font-black sm:text-2xl">
    <img src={Logo} className="h-10 w-10 object-contain sm:h-12 sm:w-12" alt="" />
    Grocer<span className="-ml-1 text-green-700">Ease</span>
  </a>;
}

export function LandingSectionLinks({ className, onChoose }) {
  return sections.map(([id, label]) => <a key={id} href={'#' + id} className={className} onClick={onChoose}>{label}</a>);
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  const link = 'flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-semibold hover:bg-green-50';
  const register = 'flex min-h-11 items-center justify-center rounded-lg bg-red-500 px-4 text-sm font-semibold text-white hover:bg-red-600';
  return <header className="border-b border-gray-200 bg-white">
    <nav aria-label="Main navigation" className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3 sm:gap-3 sm:px-6 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-5 lg:py-4"
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}>
      <div className="mr-auto"><LandingBrand /></div>
      <div id="public-navigation" className={(open ? 'flex' : 'hidden') + ' order-last w-full flex-col gap-2 border-t border-gray-100 pt-2 lg:order-none lg:flex lg:w-auto lg:flex-row lg:items-center lg:border-0 lg:pt-0'}>
        <div className="grid grid-cols-2 gap-1 lg:flex">
          <LandingSectionLinks className={link} onChoose={() => setOpen(false)} />
        </div>
        <Link to="/register" className={register + ' min-[440px]:hidden'}>Register</Link>
      </div>
      <div className="flex items-center gap-2 lg:justify-self-end">
        <Link to="/login" className="flex min-h-11 items-center justify-center rounded-lg border border-green-700 px-3 text-sm font-semibold text-green-700 hover:bg-green-50">Login</Link>
        <Link to="/register" className={register + ' hidden min-[440px]:flex'}>Register</Link>
        <button ref={toggle} type="button" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="public-navigation" onClick={() => setOpen(value => !value)} className="flex h-11 w-11 items-center justify-center rounded-lg border border-gray-200 lg:hidden">
          {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>
    </nav>
  </header>;
}
