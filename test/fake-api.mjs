/** Stands in for api.parceleta.dev inside the test network. Every call is printed as one JSON line. */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';

const parcels = Array.from({ length: 60 }, (_, i) => ({ object: 'tracking', id: `id/${i}`, trackingNumber: `RR${i}`, reference: `Order ${i}`, status: 'IN_TRANSIT', carrier: { slug: 'dhl', name: 'DHL' }, latestEvent: { description: 'Sorted', location: null }, events: [] }));
const carriers = Array.from({ length: 120 }, (_, i) => ({ slug: `carrier-${i}`, name: `Carrier ${i}` }));

createServer({ key: readFileSync('/test/key.pem'), cert: readFileSync('/test/cert.pem') }, async (req, res) => {
	let raw = '';
	for await (const chunk of req) raw += chunk;
	const url = new URL(req.url, 'https://api.parceleta.dev');
	const q = Object.fromEntries(url.searchParams);
	const path = url.pathname.replace('/api/v1', '');
	const send = (status, body) => {
		console.log(JSON.stringify({ method: req.method, path, q, body: raw && JSON.parse(raw), status }));
		res.writeHead(status, status === 204 ? {} : { 'content-type': 'application/json' });
		res.end(status === 204 ? undefined : JSON.stringify(body));
	};
	const fail = (status, error, message) => send(status, { error, message });
	if (req.headers.authorization !== 'Bearer pt_sk_test') return fail(401, 'unauthorized', 'Invalid or revoked API key.');
	// The real API refuses an empty body that says it is JSON.
	if (req.headers['content-type'] === 'application/json' && !raw) return fail(400, 'invalid_body', 'Body is empty.');
	if (path === '/carriers') return send(200, { object: 'list', data: carriers });
	if (path === '/detect') return send(200, { normalized: q.number, candidates: [{ slug: 'dhl', name: 'DHL', score: 90 }] });
	if (path === '/trackings' && req.method === 'POST') {
		const body = JSON.parse(raw);
		if (body.trackingNumber === 'FULL') return fail(402, 'quota_exceeded', 'Monthly tracking credits used up (50).');
		return send(201, { ...parcels[0], ...body });
	}
	if (path === '/trackings') {
		const from = Number(q.cursor ?? 0);
		const limit = Number(q.limit ?? 20);
		const found = parcels.filter((p) => !q.reference || p.reference === q.reference);
		const more = found.length > from + limit;
		return send(200, { object: 'list', data: found.slice(from, from + limit), hasMore: more, nextCursor: more ? String(from + limit) : null });
	}
	const [, , id, action] = path.split('/').map(decodeURIComponent);
	const found = parcels.find((p) => p.id === id);
	if (!found) return fail(404, 'not_found', 'Tracking not found.');
	if (req.method === 'DELETE') return send(204);
	return send(200, { ...found, ...(req.method === 'PATCH' ? JSON.parse(raw) : {}), refreshed: action === 'refresh' });
}).listen(443);
