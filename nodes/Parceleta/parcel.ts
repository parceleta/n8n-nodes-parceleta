import type { INodeProperties } from 'n8n-workflow';

const show = (...operation: string[]) => ({ show: { resource: ['parcel'], operation } });

/** The parcel's address in the API. Its ID comes from another step, so it can hold anything. */
const byId = '=/trackings/{{encodeURIComponent($parameter["parcelId"])}}';

export const parcelOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['parcel'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create a parcel',
				description:
					'Start tracking a number and get where the parcel is. A number you already track is returned as it is.',
				routing: { request: { method: 'POST', url: '/trackings' } },
			},
			{
				name: 'Delete',
				value: 'delete',
				action: 'Delete a parcel',
				description: 'Stop tracking a parcel',
				routing: {
					request: { method: 'DELETE', url: byId },
					output: { postReceive: [{ type: 'set', properties: { value: '={{ { "deleted": true } }}' } }] },
				},
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get a parcel',
				description: 'Get a parcel with its latest status and all scans',
				routing: { request: { method: 'GET', url: byId } },
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many parcels',
				description: 'Get many parcels, newest first, or find one by its number or reference',
				routing: {
					request: { method: 'GET', url: '/trackings' },
					output: { postReceive: [{ type: 'rootProperty', properties: { property: 'data' } }] },
				},
			},
			{
				name: 'Refresh',
				value: 'refresh',
				action: 'Refresh a parcel',
				description: 'Ask the carrier for the latest status now, at most once a minute per parcel',
				routing: {
					request: {
						method: 'POST',
						url: '=/trackings/{{encodeURIComponent($parameter["parcelId"])}}/refresh',
						body: {},
					},
				},
			},
			{
				name: 'Update',
				value: 'update',
				action: 'Update a parcel',
				description: 'Correct the carrier or the reference of a parcel',
				routing: { request: { method: 'PATCH', url: byId } },
			},
		],
		default: 'create',
	},
];

export const parcelFields: INodeProperties[] = [
	{
		displayName: 'Tracking Number',
		name: 'trackingNumber',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 1Z999AA10123456784',
		description: 'The number the carrier gave the parcel',
		displayOptions: show('create'),
		routing: { send: { type: 'body', property: 'trackingNumber' } },
	},
	{
		displayName: 'Parcel ID',
		name: 'parcelId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 0b8f9a52-6d0e-4f0c-9d3b-8c1f0a7e2d41',
		description: 'The ID that the Create and Get Many operations return',
		displayOptions: show('get', 'delete', 'refresh', 'update'),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('create'),
		options: [
			{
				displayName: 'Carrier',
				name: 'carrier',
				type: 'string',
				default: '',
				placeholder: 'e.g. dhl',
				description:
					'The carrier\'s slug, from Carrier: Get Many. Leave empty to let Parceleta recognise the carrier from the number.',
				routing: { send: { type: 'body', property: 'carrier', value: '={{ $value || undefined }}' } },
			},
			{
				displayName: 'Reference',
				name: 'reference',
				type: 'string',
				default: '',
				placeholder: 'e.g. Order 1042',
				description: 'Your own name for the parcel, such as an order number. Returned with every update.',
				routing: { send: { type: 'body', property: 'reference', value: '={{ $value || undefined }}' } },
			},
		],
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('update'),
		options: [
			{
				displayName: 'Carrier',
				name: 'carrier',
				type: 'string',
				default: '',
				placeholder: 'e.g. dhl',
				description: 'The right carrier\'s slug, from Carrier: Get Many',
				routing: { send: { type: 'body', property: 'carrier', value: '={{ $value || undefined }}' } },
			},
			{
				displayName: 'Reference',
				name: 'reference',
				type: 'string',
				default: '',
				placeholder: 'e.g. Order 1042',
				description: 'Your own name for the parcel. Empty removes it.',
				routing: { send: { type: 'body', property: 'reference' } },
			},
		],
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: show('getAll'),
		routing: {
			send: { paginate: '={{ $value }}' },
			operations: {
				pagination: {
					type: 'generic',
					properties: {
						continue: '={{ $response.body.hasMore === true }}',
						// This replaces the whole query of every page, so the filters are repeated here.
						request: {
							qs: {
								limit: 50,
								reference: '={{ $parameter["filters"]["reference"] || undefined }}',
								trackingNumber: '={{ $parameter["filters"]["trackingNumber"] || undefined }}',
								cursor: '={{ $response.body?.nextCursor ?? undefined }}',
							},
						},
					},
				},
			},
		},
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 50 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['parcel'], operation: ['getAll'], returnAll: [false] } },
		routing: { send: { type: 'query', property: 'limit' } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('getAll'),
		options: [
			{
				displayName: 'Reference',
				name: 'reference',
				type: 'string',
				default: '',
				description: 'Only parcels added with exactly this reference, such as an order number',
				routing: { send: { type: 'query', property: 'reference', value: '={{ $value || undefined }}' } },
			},
			{
				displayName: 'Tracking Number',
				name: 'trackingNumber',
				type: 'string',
				default: '',
				description: 'Only the parcel with this number',
				routing: { send: { type: 'query', property: 'trackingNumber', value: '={{ $value || undefined }}' } },
			},
		],
	},
];
