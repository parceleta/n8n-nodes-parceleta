import type {
	IDataObject,
	INodeListSearchResult,
	ILoadOptionsFunctions,
	INodeProperties,
} from 'n8n-workflow';

export const API = 'https://api.parceleta.dev/api/v1';

export interface Scan extends IDataObject {
	occurredAt: string;
	status: string;
	description?: string;
	location?: string | null;
}
export interface Parcel extends IDataObject {
	id: string;
	trackingNumber: string;
	reference: string | null;
	status: string;
	latestEvent: Scan | null;
	/** Newest first. */
	events: Scan[];
}
export interface Page {
	data: Parcel[];
	hasMore: boolean;
	nextCursor: string | null;
}

/** What Simplify leaves of a parcel: at most ten flat fields, the most used ones first. */
export const SIMPLE_FIELDS = {
	id: 'id',
	trackingNumber: 'trackingNumber',
	reference: 'reference',
	status: 'status',
	statusLabel: 'statusLabel',
	summary: 'summary',
	carrierName: 'carrier.name',
	lastEventAt: 'lastEventAt',
	lastEvent: 'latestEvent.description',
	lastLocation: 'latestEvent.location',
};

export function simplify(parcel: Parcel): IDataObject {
	const read = (path: string) =>
		path
			.split('.')
			.reduce<unknown>((value, key) => (value as IDataObject | null | undefined)?.[key], parcel) ??
		null;
	return Object.fromEntries(
		Object.entries(SIMPLE_FIELDS).map(([name, path]) => [name, read(path)]),
	) as IDataObject;
}

export const simplifyField: INodeProperties = {
	displayName: 'Simplify',
	name: 'simplify',
	type: 'boolean',
	default: true,
	description: 'Whether to return a simplified version of the response instead of the raw data',
};

async function read<T>(
	from: ILoadOptionsFunctions,
	path: string,
	qs: IDataObject = {},
): Promise<T> {
	return (await from.helpers.httpRequestWithAuthentication.call(from, 'parceletaApi', {
		method: 'GET',
		url: `${API}${path}`,
		qs,
		json: true,
	})) as T;
}

/** The parcels to pick from, newest first. A search finds a whole tracking number or reference. */
export async function searchParcels(
	this: ILoadOptionsFunctions,
	filter?: string,
	cursor?: string,
): Promise<INodeListSearchResult> {
	const find = (qs: IDataObject) => read<Page>(this, '/trackings', { limit: 50, ...qs });
	const text = filter?.trim();
	const pages = text
		? await Promise.all([find({ trackingNumber: text }), find({ reference: text })])
		: [await find(cursor ? { cursor } : {})];
	const parcels = new Map(pages.flatMap((page) => page.data).map((parcel) => [parcel.id, parcel]));
	return {
		results: [...parcels.values()].map((parcel) => ({
			name: parcel.reference
				? `${parcel.trackingNumber} (${parcel.reference})`
				: parcel.trackingNumber,
			value: parcel.id,
			url: `https://dashboard.parceleta.dev/parcels/${encodeURIComponent(parcel.id)}`,
		})),
		paginationToken: text ? undefined : (pages[0].nextCursor ?? undefined),
	};
}

export async function searchCarriers(
	this: ILoadOptionsFunctions,
	filter = '',
): Promise<INodeListSearchResult> {
	const { data } = await read<{ data: Array<{ slug: string; name: string; tracked?: boolean }> }>(
		this,
		'/carriers',
	);
	const text = filter.trim().toLowerCase();
	return {
		results: data
			.filter(
				(c) =>
					c.tracked !== false && (c.name.toLowerCase().includes(text) || c.slug.includes(text)),
			)
			.map((c) => ({ name: c.name, value: c.slug }))
			.sort((a, b) => a.name.localeCompare(b.name, 'en')),
	};
}
