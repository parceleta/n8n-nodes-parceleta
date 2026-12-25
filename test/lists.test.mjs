/** The lists to pick a parcel or a carrier from, with n8n's request helper replaced by a stand-in. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import node from '../dist/nodes/Parceleta/Parceleta.node.js';

const { searchParcels, searchCarriers } = new node.Parceleta().methods.listSearch;
function context(answer) {
	const asked = [];
	return { asked, helpers: { httpRequestWithAuthentication: async (_credential, request) => (asked.push(request.qs), answer(request.qs)) } };
}
const parcel = (id, reference = null) => ({ id, trackingNumber: `N${id}`, reference });

test('parcels come page by page, with their reference', async () => {
	const c = context(() => ({ data: [parcel('a', 'Order 1'), parcel('b')], hasMore: true, nextCursor: 'b' }));
	const list = await searchParcels.call(c, undefined, 'x');
	assert.deepEqual(c.asked, [{ limit: 50, cursor: 'x' }]);
	assert.deepEqual(list.results.map((r) => [r.name, r.value]), [['Na (Order 1)', 'a'], ['Nb', 'b']]);
	assert.equal(list.paginationToken, 'b');
});

test('a search looks for the number and the reference, each parcel once', async () => {
	const c = context(() => ({ data: [parcel('a', 'Order 1')], hasMore: false, nextCursor: null }));
	const list = await searchParcels.call(c, ' Order 1 ');
	assert.deepEqual(c.asked, [{ limit: 50, trackingNumber: 'Order 1' }, { limit: 50, reference: 'Order 1' }]);
	assert.equal(list.results.length, 1);
	assert.equal(list.paginationToken, undefined);
});

test('carriers: only the ones that work, by name', async () => {
	const data = [{ slug: 'ups', name: 'UPS', tracked: true }, { slug: 'dhl', name: 'DHL', tracked: true }, { slug: 'no', name: 'Nowhere', tracked: false }];
	const c = context(() => ({ data }));
	assert.deepEqual((await searchCarriers.call(c)).results.map((r) => r.value), ['dhl', 'ups']);
	assert.deepEqual((await searchCarriers.call(c, 'Up')).results.map((r) => r.value), ['ups']);
});
