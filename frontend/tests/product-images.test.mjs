import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { productImagePath } from '../src/services/product-images.js';

test('product photos use local paths and refuse external URLs or traversal', () => {
  assert.equal(productImagePath({ image_path: 'products/initial/ufc-tomato-200g.jpg' }), '/products/initial/ufc-tomato-200g.jpg');
  const filename = 'a'.repeat(32) + '.webp';
  assert.equal(productImagePath({ image_path: 'product-uploads/' + filename }), 'http://localhost:8000/api/public/product-photos/' + filename);
  assert.equal(productImagePath({ image_path: 'product-uploads/subfolder/' + filename }), null);
  for (const value of [null, undefined, 'https://other.test/a.jpg', '//other.test/a.png', '../secret.png', 'products/../../private.jpg', 'products/a.svg', 'javascript:alert(1)']) assert.equal(productImagePath({ image_path: value }), null);
});
test('initial catalog contains two pictured products per category and no missing asset', () => {
  const manifest = JSON.parse(readFileSync(fileURLToPath(new URL('../../backend/laravel/database/data/initial-products.json', import.meta.url)), 'utf8'));
  const categories = new Map();
  assert.equal(manifest.items.length, 18);
  for (const item of manifest.items) {
    categories.set(item.category, (categories.get(item.category) || 0)+1);
    assert.ok(productImagePath(item));
    assert.ok(existsSync(fileURLToPath(new URL('../public/'+item.image_path, import.meta.url))));
    assert.match(item.source_page, /^https:\/\//);
  }
  assert.equal(categories.size, 9); assert.deepEqual([...categories.values()], Array(9).fill(2));
});
