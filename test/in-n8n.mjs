/**
 * Runs the built nodes in a real n8n (Docker, image n8nio/n8n) against a stand-in for our API:
 *   npm run test:n8n
 * Everything it starts is removed at the end.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const IMAGE = process.env.N8N_IMAGE ?? 'n8nio/n8n:latest';
const root = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'parceleta-n8n-'));
const name = `parceleta-n8n-${process.pid}`;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const quiet = (...args) => spawnSync('docker', args, { stdio: 'ignore' });

/** A chain of our nodes, one item from step to step. */
function workflow(id, steps) {
	const nodes = [{ id: 'start', name: 'Start', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 0], parameters: {} }];
	const connections = {};
	for (const [step, parameters] of steps) {
		connections[nodes.at(-1).name] = { main: [[{ node: step, type: 'main', index: 0 }]] };
		nodes.push({ id: step, name: step, type: '@parceleta/n8n-nodes-parceleta.parceleta', typeVersion: 1, position: [nodes.length * 200, 0], executeOnce: true, parameters, credentials: { parceletaApi: { id: 'cred1', name: 'Parceleta' } } });
	}
	return { id, name: id, active: false, nodes, connections, settings: {} };
}
const parcel = (operation, more = {}) => ({ resource: 'parcel', operation, ...more });
const text = "={{ $('Create').item.json.id }}";
const ID = { __rl: true, mode: 'id', value: text };

try {
	execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=api.parceleta.dev', '-addext', 'subjectAltName=DNS:api.parceleta.dev', '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')], { stdio: 'ignore' });
	cpSync(join(root, 'test/fake-api.mjs'), join(dir, 'fake-api.mjs'));
	const installed = join(dir, 'home/nodes/node_modules/@parceleta/n8n-nodes-parceleta');
	mkdirSync(installed, { recursive: true });
	cpSync(join(root, 'dist'), join(installed, 'dist'), { recursive: true });
	cpSync(join(root, 'package.json'), join(installed, 'package.json'));
	writeFileSync(join(dir, 'home/nodes/package.json'), '{"private":true}');
	writeFileSync(join(dir, 'credentials.json'), JSON.stringify([{ id: 'cred1', name: 'Parceleta', type: 'parceletaApi', data: { apiKey: 'pt_sk_test' } }]));
	writeFileSync(join(dir, 'workflows.json'), JSON.stringify([
		workflow('all', [
			['Create', parcel('create', { trackingNumber: 'RR1', additionalFields: { reference: 'Order 1042', carrier: { __rl: true, mode: 'list', value: '' } } })],
			['Get', parcel('get', { parcelId: ID })],
			['Update', parcel('update', { parcelId: ID, updateFields: { carrier: { __rl: true, mode: 'list', value: 'dhl' }, reference: '' }, simplify: false })],
			['Refresh', parcel('refresh', { parcelId: ID, simplify: false })],
			// Saved before 0.2.0: the parcel and the carrier are plain texts.
			['Older', parcel('update', { parcelId: text, updateFields: { carrier: 'ups' } })],
			['Every', parcel('getAll', { returnAll: true })],
			['Three', parcel('getAll', { returnAll: false, limit: 3 })],
			['Find', parcel('getAll', { returnAll: true, filters: { reference: 'Order 7' } })],
			['Carriers', { resource: 'carrier', operation: 'getAll', returnAll: false, limit: 5 }],
			['AllCarriers', { resource: 'carrier', operation: 'getAll', returnAll: true }],
			['Detect', { resource: 'carrier', operation: 'detect', trackingNumber: 'RR 1' }],
			['Delete', parcel('delete', { parcelId: ID })],
		]),
		workflow('full', [['Create', parcel('create', { trackingNumber: 'FULL' })]]),
	]));
	chmodSync(dir, 0o755);

	docker('network', 'create', name);
	docker('run', '-d', '--name', `${name}-api`, '--network', name, '--network-alias', 'api.parceleta.dev', '--user', 'root', '--entrypoint', 'node', '-v', `${dir}:/test:ro`, IMAGE, '/test/fake-api.mjs');
	docker('run', '-d', '--name', name, '--network', name, '--entrypoint', 'sleep', '-v', `${dir}:/test:ro`, '-e', 'NODE_EXTRA_CA_CERTS=/test/cert.pem', '-e', 'N8N_DIAGNOSTICS_ENABLED=false', '-e', 'N8N_VERSION_NOTIFICATIONS_ENABLED=false', IMAGE, '600');
	const sh = (command) => {
		const r = spawnSync('docker', ['exec', name, 'sh', '-c', command], { encoding: 'utf8', maxBuffer: 50_000_000 });
		return { code: r.status, out: `${r.stdout}${r.stderr}` };
	};
	// n8n makes its encryption key and database on the first start; since version 3 an import needs them.
	const start = sh('mkdir -p ~/.n8n && cp -r /test/home/nodes ~/.n8n/ && { n8n start > /tmp/start.log 2>&1 & p=$!; for i in $(seq 90); do wget -qO- http://127.0.0.1:5678/healthz/readiness > /dev/null 2>&1 && break; sleep 1; done; sleep 3; kill $p; wait $p; cat /tmp/start.log; }');
	assert.match(start.out, /n8n ready on/);
	const setup = sh('n8n import:credentials --input=/test/credentials.json && n8n import:workflow --input=/test/workflows.json');
	assert.equal(setup.code, 0, setup.out);

	const run = sh('n8n execute --id=all --rawOutput');
	const json = run.out.slice(run.out.indexOf('{\n'), run.out.lastIndexOf('}') + 1);
	assert.ok(json, run.out);
	const { resultData } = JSON.parse(json).data;
	assert.equal(resultData.error, undefined, JSON.stringify(resultData.error)?.slice(0, 2000));
	const items = (step) => resultData.runData[step][0].data.main[0].map((i) => i.json);
	assert.deepEqual([items('Create')[0].trackingNumber, items('Create')[0].reference], ['RR1', 'Order 1042']);
	assert.equal(items('Get')[0].id, 'id/0');
	assert.equal(items('Refresh')[0].refreshed, true);
	assert.deepEqual(items('Get')[0], { id: 'id/0', trackingNumber: 'RR0', reference: 'Order 0', status: 'IN_TRANSIT', statusLabel: null, summary: null, carrierName: 'DHL', lastEventAt: null, lastEvent: 'Sorted', lastLocation: null });
	assert.deepEqual(items('Every')[59], { ...items('Get')[0], id: 'id/59', trackingNumber: 'RR59', reference: 'Order 59' });
	assert.equal(items('Update')[0].object, 'tracking');
	assert.deepEqual(['Every', 'Three', 'Find', 'Carriers', 'AllCarriers', 'Detect'].map((s) => items(s).length), [60, 3, 1, 5, 120, 1]);
	assert.deepEqual(items('Delete'), [{ deleted: true }]);

	const calls = docker('logs', `${name}-api`).trim().split('\n').map((line) => JSON.parse(line));
	const sent = (method, path) => calls.filter((c) => c.method === method && c.path === path);
	assert.deepEqual(sent('POST', '/trackings')[0].body, { trackingNumber: 'RR1', reference: 'Order 1042' });
	assert.deepEqual(sent('PATCH', '/trackings/id%2F0')[0].body, { carrier: 'dhl', reference: '' });
	assert.deepEqual(sent('PATCH', '/trackings/id%2F0')[1].body, { carrier: 'ups' });
	assert.deepEqual(sent('GET', '/trackings').map((c) => c.q), [{ limit: '50' }, { limit: '50', cursor: '50' }, { limit: '3' }, { limit: '50', reference: 'Order 7' }]);
	assert.ok(calls.every((c) => c.status < 300));

	const full = sh('n8n execute --id=full --rawOutput');
	assert.match(full.out, /Monthly tracking credits used up/);
	console.log(`ok: ${calls.length} calls, every operation works in ${IMAGE}`);
} catch (error) {
	console.error(error);
	process.exitCode = 1;
} finally {
	quiet('rm', '-f', name, `${name}-api`);
	quiet('network', 'rm', name);
	rmSync(dir, { recursive: true, force: true });
}
