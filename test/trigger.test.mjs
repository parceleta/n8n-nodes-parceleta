/** The trigger's rules, with n8n's helpers replaced by a stand-in. `npm test` builds first. */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import trigger from '../dist/nodes/ParceletaTrigger/ParceletaTrigger.node.js';

const node = new trigger.ParceletaTrigger();
const now = Date.now();
const at = (hoursAgo) => new Date(now - hoursAgo * 3_600_000).toISOString();
const parcel = (id, status, scans = [[status, 0]]) => {
	const events = scans.map(([s, hours]) => ({ status: s, occurredAt: at(hours) }));
	return { id, status, events, latestEvent: events[0] ?? null };
};

let memory;
let pages;
let asked;
let sent;
beforeEach(() => ([memory, pages, asked] = [{}, [], []]));

async function poll({ event = 'statusChanged', statuses = [], mode = 'trigger', simplify = false } = {}) {
	const out = await node.poll.call({
		getMode: () => mode,
		getNode: () => ({ name: 'Parceleta Trigger', type: 'x', typeVersion: 1, position: [0, 0], parameters: {} }),
		getNodeParameter: (name) => ({ event, simplify, options: { statuses } })[name],
		getWorkflowStaticData: () => memory,
		helpers: {
			returnJsonArray: (list) => list.map((json) => ({ json })),
			httpRequestWithAuthentication: async (credential, request) => {
				assert.equal(credential, 'parceletaApi');
				asked.push(request.qs);
				const next = pages.shift();
				if (next instanceof Error) throw next;
				return { object: 'list', hasMore: false, nextCursor: null, data: [], ...next };
			},
		},
	});
	sent = out?.[0].map((item) => item.json) ?? [];
	return out ? sent.map((json) => json.id) : null;
}
/** Switched on earlier, nothing read yet. */
const switchedOn = () => (memory = { since: at(1) });

test('the first poll only marks the moment', async () => {
	assert.equal(await poll(), null);
	assert.equal(asked.length, 0);
	assert.ok(memory.since);
});

test('reads every page and goes on from the last cursor', async () => {
	switchedOn();
	pages = [
		{ data: [parcel('a', 'IN_TRANSIT')], hasMore: true, nextCursor: 'c1' },
		{ data: [parcel('b', 'DELIVERED')], nextCursor: 'c2' },
	];
	assert.deepEqual(await poll(), ['a', 'b']);
	assert.equal(await poll(), null);
	assert.deepEqual(asked.map((q) => q.cursor), [undefined, 'c1', 'c2']);
	assert.ok(asked.every((q) => q.updatedSince === memory.since));
});

test('"status changed" ignores another scan with the same status', async () => {
	switchedOn();
	pages = [{ data: [parcel('a', 'IN_TRANSIT')] }, { data: [parcel('a', 'IN_TRANSIT')] }, { data: [parcel('a', 'DELIVERED')] }];
	assert.deepEqual(await poll(), ['a']);
	assert.equal(await poll(), null);
	assert.deepEqual(await poll(), ['a']);
});

test('a parcel that had its status long before switching on is no news, a new one is', async () => {
	switchedOn();
	pages = [
		{
			data: [
				parcel('old', 'IN_TRANSIT', [['IN_TRANSIT', 0], ['IN_TRANSIT', 90], ['PENDING', 95]]),
				parcel('new', 'DELIVERED', [['DELIVERED', 2], ['IN_TRANSIT', 90]]),
				parcel('waiting', 'PENDING', []),
			],
		},
	];
	assert.deepEqual(await poll(), ['new']);
});

test('"new scan" fires every time, but not for a parcel without scans', async () => {
	switchedOn();
	pages = [{ data: [parcel('a', 'IN_TRANSIT'), parcel('b', 'PENDING', [])] }, { data: [parcel('a', 'IN_TRANSIT')] }];
	assert.deepEqual(await poll({ event: 'newScan' }), ['a']);
	assert.deepEqual(await poll({ event: 'newScan' }), ['a']);
});

test('the status filter does not hide later changes', async () => {
	switchedOn();
	pages = [{ data: [parcel('a', 'IN_TRANSIT')] }, { data: [parcel('a', 'DELIVERED')] }];
	assert.equal(await poll({ statuses: ['DELIVERED'] }), null);
	assert.deepEqual(await poll({ statuses: ['DELIVERED'] }), ['a']);
});

test('a poll that fails halfway is repeated in full', async () => {
	switchedOn();
	pages = [{ data: [parcel('a', 'DELIVERED')], hasMore: true, nextCursor: 'c1' }, new Error('down')];
	await assert.rejects(poll());
	pages = [{ data: [parcel('a', 'DELIVERED')], nextCursor: 'c1' }];
	assert.deepEqual(await poll(), ['a']);
});

test('a test event leaves the memory alone', async () => {
	pages = [{ data: [parcel('a', 'IN_TRANSIT'), parcel('b', 'DELIVERED')] }];
	assert.deepEqual(await poll({ mode: 'manual', statuses: ['DELIVERED'] }), ['b']);
	assert.deepEqual(memory, {});
});

test('Simplify leaves ten flat fields', async () => {
	switchedOn();
	pages = [{ data: [{ ...parcel('a', 'DELIVERED'), trackingNumber: 'N1', carrier: { slug: 'dhl', name: 'DHL' } }] }];
	await poll({ simplify: true });
	assert.equal(Object.keys(sent[0]).length, 10);
	assert.deepEqual([sent[0].id, sent[0].carrierName, sent[0].reference], ['a', 'DHL', null]);
});
