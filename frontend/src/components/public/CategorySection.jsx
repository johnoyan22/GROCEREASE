import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ProductImage from '../ProductImage';
import { getPublicCategories } from '../../services/api';

const descriptions = {
  beverages: 'Water, soft drinks, and everyday refreshments.',
  'canned goods': 'Pantry favorites for quick, easy meals.',
  'hair care': 'Shampoo and essentials for your hair.',
  'meat & poultry': 'Chicken and pork for home-cooked meals.',
  'oral care': 'Everyday essentials for a fresh smile.',
  'personal care': 'Daily care and hygiene essentials.',
  deodorants: 'Everyday freshness and personal care.',
  sauces: 'Flavorful sauces for your favorite dishes.',
  snacks: 'Crunchy bites for a quick snack break.',
  staples: 'Pasta and pantry basics for everyday cooking.',
};

function CategorySection() {
  const [catalog, setCatalog] = useState({ categories: [], loading: true, error: '' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 10000);
    getPublicCategories({ signal: controller.signal }).then(data => {
      if (!Array.isArray(data.categories)) throw new Error('Unexpected category response.');
      if (active) setCatalog({ categories: data.categories.slice(0, 24), loading: false, error: '' });
    }).catch(() => {
      if (active) setCatalog({ categories: [], loading: false, error: 'Categories could not be loaded.' });
    }).finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [version]);

  return (
    <section id="categories" aria-label="Shop by category" className="mx-auto mt-8 max-w-7xl sm:mt-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-green-900 sm:text-3xl">Shop by Category</h2>
        <Link to="/login" className="flex min-h-11 items-center font-semibold text-green-800 hover:underline">Start shopping &rarr;</Link>
      </div>
      {catalog.loading && <div role="status" className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"><span className="sr-only">Loading categories…</span>{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-60 animate-pulse rounded-2xl bg-gray-50" />)}</div>}
      {catalog.error && <p role="status" className="mt-5 text-sm text-gray-600">{catalog.error} <button type="button" className="min-h-11 px-2 font-semibold text-green-800 underline" onClick={() => { setCatalog({ categories: [], loading: true, error: '' }); setVersion(n => n + 1); }}>Try again</button></p>}
      {!catalog.loading && !catalog.error && !catalog.categories.length && <p className="mt-5 text-sm text-gray-600">Sign in to explore the available store catalogs.</p>}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
        {catalog.categories.map(category => <Link key={category.name} to="/login" aria-label={'Shop ' + category.name} className="group min-w-0 rounded-2xl border border-gray-200 bg-white p-3 transition hover:border-green-700 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800 sm:p-4">
          <ProductImage product={category} className="h-32 w-full sm:h-36" />
          <h3 className="mt-3 break-words text-base font-semibold text-green-900 group-hover:underline">{category.name}</h3>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">{descriptions[category.name.toLowerCase()] || 'Explore everyday essentials in this category.'}</p>
        </Link>)}
      </div>
    </section>
  );
}

export default CategorySection;
