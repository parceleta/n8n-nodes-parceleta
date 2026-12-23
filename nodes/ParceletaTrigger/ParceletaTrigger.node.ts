import {
	NodeApiError,
	NodeConnectionTypes,
	type IDataObject,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type IPollFunctions,
	type JsonObject,
} from 'n8n-workflow';

interface Scan extends IDataObject {
	occurredAt: string;
	status: string;
}
interface Parcel extends IDataObject {
	id: string;
	status: string;
	latestEvent: Scan | null;
	/** Newest first. */
	events: Scan[];
}
interface Page {
	data: Parcel[];
	hasMore: boolean;
	nextCursor: string | null;
}
/** Kept by n8n between polls. */
interface Memory extends IDataObject {
	since?: string;
	cursor?: string;
	/** Last status per parcel, to tell a new status from another scan with the same one. Oldest first. */
	statuses?: Record<string, string>;
}

const PAGE_SIZE = 50;
/** A poll stops here and the next one goes on from the same place, so a long backlog can't block the workflow. */
const MAX_PAGES = 20;
const MAX_STATUSES = 5000;
/** Carriers report scans late: a status that began this long before the trigger was switched on still counts as new. */
const LATE_MS = 24 * 60 * 60 * 1000;

/** For a parcel seen for the first time: whether it got its present status only recently. */
function isRecent(parcel: Parcel, since: string): boolean {
	if (parcel.status === 'PENDING') return false;
	const before = parcel.events.findIndex((scan) => scan.status !== parcel.status);
	const first = parcel.events[before === -1 ? parcel.events.length - 1 : before - 1];
	return !first || Date.parse(first.occurredAt) > Date.parse(since) - LATE_MS;
}

export class ParceletaTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Parceleta Trigger',
		name: 'parceletaTrigger',
		icon: {
			light: 'file:../../icons/parceleta.svg',
			dark: 'file:../../icons/parceleta.dark.svg',
		},
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow when a parcel moves',
		defaults: {
			name: 'Parceleta Trigger',
		},
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'parceletaApi', required: true }],
		properties: [
			{
				displayName: 'Trigger On',
				name: 'event',
				type: 'options',
				default: 'statusChanged',
				options: [
					{
						name: 'New Scan',
						value: 'newScan',
						description: 'Every time the carrier reports something new',
					},
					{
						name: 'Status Changed',
						value: 'statusChanged',
						description: 'Only when a parcel gets another status, for example Delivered',
					},
				],
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Statuses',
						name: 'statuses',
						type: 'multiOptions',
						default: [],
						description: 'Only parcels with one of these statuses. Leave empty for all.',
						options: [
							{ name: 'Available for Pickup', value: 'AVAILABLE_FOR_PICKUP' },
							{ name: 'Customs Hold', value: 'CUSTOMS_HOLD' },
							{ name: 'Delivered', value: 'DELIVERED' },
							{ name: 'Exception', value: 'EXCEPTION' },
							{ name: 'Expired', value: 'EXPIRED' },
							{ name: 'In Transit', value: 'IN_TRANSIT' },
							{ name: 'Out for Delivery', value: 'OUT_FOR_DELIVERY' },
							{ name: 'Pending', value: 'PENDING' },
						],
					},
				],
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const { statuses: wanted = [] } = this.getNodeParameter('options', {}) as { statuses?: string[] };
		const matches = (p: Parcel) => wanted.length === 0 || wanted.includes(p.status);
		const read = async (qs: IDataObject): Promise<Page> => {
			try {
				return (await this.helpers.httpRequestWithAuthentication.call(this, 'parceletaApi', {
					method: 'GET',
					url: 'https://api.parceleta.dev/api/v1/trackings',
					qs,
					json: true,
				})) as Page;
			} catch (error) {
				throw new NodeApiError(this.getNode(), error as JsonObject);
			}
		};

		// "Fetch Test Event" shows a real parcel and leaves the memory alone.
		if (this.getMode() === 'manual') {
			const { data } = await read({ limit: PAGE_SIZE });
			const example = data.find(matches) ?? data[0];
			return example ? [this.helpers.returnJsonArray([example])] : null;
		}

		const memory = this.getWorkflowStaticData('node') as Memory;
		// The first poll after switching on only marks the moment: old parcels start nothing.
		if (!memory.since) {
			memory.since = new Date().toISOString();
			return null;
		}

		const everyScan = this.getNodeParameter('event') === 'newScan';
		const statuses = new Map(Object.entries(memory.statuses ?? {}));
		const fired: Parcel[] = [];
		let cursor = memory.cursor;
		for (let page = 0; page < MAX_PAGES; page++) {
			const { data, hasMore, nextCursor } = await read({
				updatedSince: memory.since,
				limit: PAGE_SIZE,
				...(cursor ? { cursor } : {}),
			});
			for (const parcel of data) {
				const before = statuses.get(parcel.id);
				statuses.delete(parcel.id);
				statuses.set(parcel.id, parcel.status);
				// A parcel that was just added and has no scan yet hasn't moved.
				const moved = everyScan
					? parcel.latestEvent !== null
					: before === undefined
						? isRecent(parcel, memory.since)
						: parcel.status !== before;
				if (moved && matches(parcel)) fired.push(parcel);
			}
			cursor = nextCursor ?? cursor;
			if (!hasMore) break;
		}
		// Saved only now: a poll that failed halfway is repeated from the start and nothing is lost.
		if (cursor) memory.cursor = cursor;
		memory.statuses = Object.fromEntries([...statuses].slice(-MAX_STATUSES));
		return fired.length > 0 ? [this.helpers.returnJsonArray(fired)] : null;
	}
}
