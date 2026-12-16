import assert from 'node:assert/strict';
import { branchFromPath, viewFromLocation, pathForView } from '../src/routing.js';

assert.equal(branchFromPath('/'), 'cuppa');
assert.equal(branchFromPath('/category/3'), 'cuppa');
assert.equal(branchFromPath('/up'), 'up');
assert.equal(branchFromPath('/up/category/3'), 'up');
assert.equal(branchFromPath('/yarmag'), 'yarmag');
assert.equal(branchFromPath('/yarmag/product/5'), 'yarmag');

assert.deepEqual(viewFromLocation('/up/category/3', ''), { name: 'category', categoryId: 3 });
assert.deepEqual(viewFromLocation('/up', ''), { name: 'home' });
assert.deepEqual(viewFromLocation('/yarmag/product/5', ''), { name: 'product', productId: 5 });
assert.deepEqual(viewFromLocation('/category/3', ''), { name: 'category', categoryId: 3 });

assert.equal(pathForView({ name: 'category', categoryId: 3 }, [], 'up'), '/up/category/3');
assert.equal(pathForView({ name: 'home' }, [], 'up'), '/up');
assert.equal(pathForView({ name: 'home' }, [], 'cuppa'), '/');
assert.equal(pathForView({ name: 'product', productId: 5 }, [], 'yarmag'), '/yarmag/product/5');
assert.equal(pathForView({ name: 'checkout' }, []), '/checkout'); // default branch param still works for existing callers

console.log('PASS branch-prefix routing');
