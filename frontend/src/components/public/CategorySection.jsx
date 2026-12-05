import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import ProductImage from '../ProductImage';
import { getPublicCategories } from '../../services/api';
import beverages from '../../assets/images/categories/beverages.webp';
import cannedGoods from '../../assets/images/categories/canned-goods.webp';
import snacks from '../../assets/images/categories/snacks.webp';
import personalCare from '../../assets/images/categories/personal-care.webp';
import staples from '../../assets/images/categories/staples.webp';
import meatPoultry from '../../assets/images/categories/meat-poultry.webp';

const featured = [
  ['Beverages', beverages],
  ['Canned Goods', cannedGoods],
  ['Snacks', snacks],
  ['Personal Care', personalCare, 'hair care'],
  ['Staples', staples],
  ['Meat & Poultry', meatPoultry, 'meat and poultry'],
];
function categoryCards(categories) {
  if (!categories.length) return featured.map(([name, image]) => ({ category: { name }, image }));
  const names = new Map(categories.map(category => [category.name.trim().toLowerCase(), category]));
  const cards = featured.flatMap(([name, image, alias]) => {
    const category = names.get(name.toLowerCase()) ?? names.get(alias);
    return category ? [{ category, image }] : [];
  });
  const matched = new Set(cards.map(card => card.category));
  return [...cards, ...categories.filter(category => !matched.has(category)).map(category => ({ category }))];
}

function CategoryCarousel({ cards }) {
  const track = useRef(null);
  const settleTimer = useRef(null);
  const scrolling = useRef(false);
  const [loop, setLoop] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [held, setHeld] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const count = cards.length;

  useEffect(() => {
    const element = track.current;
    const size = new ResizeObserver(() => setLoop(count > Number(getComputedStyle(element).getPropertyValue('--category-columns'))));
    const intersection = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = event => setReducedMotion(event.matches);
    size.observe(element);
    intersection.observe(element);
    preference.addEventListener('change', updateMotion);
    return () => {
      size.disconnect();
      intersection.disconnect();
      preference.removeEventListener('change', updateMotion);
    };
  }, [count]);

  useLayoutEffect(() => {
    const element = track.current;
    element.scrollLeft = loop ? element.children[count].offsetLeft - element.children[0].offsetLeft : 0;
    return () => {
      clearTimeout(settleTimer.current);
      scrolling.current = false;
    };
  }, [count, loop]);

  // Reposition the track when scrolling stops. The copies have the same geometry as the originals.
  function settleScroll() {
    const element = track.current;
    scrolling.current = true;
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      scrolling.current = false;
      if (!loop) return;
      const first = element.children[0].offsetLeft;
      const start = element.children[count].offsetLeft - first;
      const end = element.children[2 * count].offsetLeft - first;
      if (element.scrollLeft < start - 1) element.scrollLeft += start;
      else if (element.scrollLeft >= end - 1) element.scrollLeft -= end - start;
    }, 150);
  }

  const move = useCallback(direction => {
    const element = track.current;
    const first = element.children[0].getBoundingClientRect();
    const second = element.children[1].getBoundingClientRect();
    const step = second.left - first.left;
    const index = Math.round(element.scrollLeft / step) + direction;
    const item = element.children[Math.min(element.children.length - 1, Math.max(0, index))];
    element.scrollTo({ left: item.offsetLeft - element.children[0].offsetLeft, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [reducedMotion]);

  useEffect(() => {
    if (!loop || !visible || reducedMotion || hovered || focused || held) return;
    const timer = setInterval(() => {
      if (!scrolling.current && !document.hidden) move(1);
    }, 3500);
    return () => clearInterval(timer);
  }, [loop, visible, reducedMotion, hovered, focused, held, move]);

  return <div onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }} onPointerLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }}>
    <ul ref={track} aria-label="Grocery categories" tabIndex={loop ? 0 : undefined}
      className="landing-category-track relative mt-4 snap-x snap-mandatory overflow-x-auto overscroll-x-contain pb-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800"
      onKeyDown={event => {
        if (!loop || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }}
      onScroll={settleScroll} onPointerDown={() => setHeld(true)} onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)} onPointerLeave={() => setHeld(false)}>
      {(loop ? ['before', 'original', 'after'] : ['original']).flatMap(band => cards.map(({ category, image }) => {
        const cloned = band !== 'original';
        return <li key={band + category.name} aria-hidden={cloned || undefined}
          className="flex min-w-0 snap-start flex-col rounded-2xl border border-gray-200 bg-white p-2 shadow-sm sm:p-2.5">
          <div aria-hidden="true" className="aspect-square overflow-hidden rounded-xl bg-white">
            {image ? <img src={image} alt="" loading="lazy" decoding="async" className="block h-full w-full object-contain" /> : <ProductImage product={category} className="h-full w-full" />}
          </div>
          <span className="px-1 pt-2 pb-1 text-sm font-semibold leading-tight text-green-900 sm:text-base">{category.name}</span>
        </li>;
      }))}
    </ul>
  </div>;
}

export default function CategorySection() {
  const [catalog, setCatalog] = useState({ categories: [], loading: true, error: '' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 10000);
    getPublicCategories({ signal: controller.signal }).then(data => {
      if (!Array.isArray(data.categories)) throw new Error('Unexpected category response.');
      const categories = data.categories.filter(category => typeof category?.name === 'string' && category.name.trim()).slice(0, 24);
      if (active) setCatalog({ categories, loading: false, error: '' });
    }).catch(() => {
      if (active) setCatalog({ categories: [], loading: false, error: 'Categories could not be loaded.' });
    }).finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [version]);

  return <section id="categories" tabIndex={-1} aria-label="Shop by category" className="landing-section relative min-w-0">
    <header className="mb-3">
      <h2 className="text-2xl font-bold tracking-tight text-green-900 sm:text-3xl">Explore Your Everyday Essentials</h2>
      <p className="mt-2 text-sm leading-relaxed text-gray-600 sm:text-base">Find everything you need for your daily grocery shopping.</p>
    </header>
    {catalog.loading && <div role="status" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      <span className="sr-only">Loading categories…</span>
      {['', '', 'hidden sm:block', 'hidden lg:block', 'hidden xl:block'].map((visibility, index) =>
        <div key={index} className={'aspect-[1/1.15] rounded-2xl bg-green-50 motion-safe:animate-pulse ' + visibility} />)}
    </div>}
    {catalog.error && <p role="status" className="mt-5 text-sm text-gray-600">{catalog.error} <button type="button" className="min-h-11 px-2 font-semibold text-green-800 underline" onClick={() => { setCatalog({ categories: [], loading: true, error: '' }); setVersion(n => n + 1); }}>Try again</button></p>}
    {!catalog.loading && !catalog.error && <>
      {!catalog.categories.length && <p className="mt-2 text-sm text-gray-600">Category previews. Check your supermarket for current availability.</p>}
      <CategoryCarousel cards={categoryCards(catalog.categories)} />
    </>}
  </section>;
}
