import type { INodeProperties } from 'n8n-workflow';
import { SIMPLE_FIELDS, simplifyField } from '../shared';

const show = (...operation: string[]) => ({ show: { resource: ['parcel'], operation } });

/** A carrier to pick from the list, or its slug from another step. A plain text comes from workflows made before 0.2.0. */
const carrierField = (description: string): INodeProperties => ({
	displayName: 'Carrier',
	name: 'carrier',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	description,
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			placeholder: 'Select a carrier...',
			typeOptions: { searchListMethod: 'searchCarriers', searchable: true },
		},
		{ displayName: 'By ID', name: 'id', type: 'string', placeholder: 'e.g. dhl' },
	],
	routing: {
		send: {
			type: 'body',
			property: 'carrier',
			value: '={{ ($value.value ?? $value) || undefined }}',
		},
	},
});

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
				action: 'Create parcel',
				description:
					'Start tracking a parcel and retrieve where it is. A number you already track is returned as it is.',
				routing: { request: { method: 'POST', url: '/trackings' } },
			},
			{
				name: 'Delete',
				value: 'delete',
				action: 'Delete parcel',
				description: 'Stop tracking a parcel',
				routing: {
					request: { method: 'DELETE', url: byId },
					output: {
						postReceive: [{ type: 'set', properties: { value: '={{ { "deleted": true } }}' } }],
					},
				},
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get parcel',
				description: 'Retrieve a parcel with its latest status and scans',
				routing: { request: { method: 'GET', url: byId } },
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many parcels',
				description:
					'Retrieve a list of parcels, newest first, or find one by its number or reference',
				routing: {
					request: { method: 'GET', url: '/trackings' },
					output: { postReceive: [{ type: 'rootProperty', properties: { property: 'data' } }] },
				},
			},
			{
				name: 'Refresh',
				value: 'refresh',
				action: 'Refresh parcel',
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
				action: 'Update parcel',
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
		displayName: 'Parcel',
		name: 'parcelId',
		type: 'resourceLocator',
		required: true,
		default: { mode: 'list', value: '' },
		description: 'The parcel to work with',
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				placeholder: 'Select a parcel...',
				typeOptions: { searchListMethod: 'searchParcels', searchable: true },
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. 0b8f9a52-6d0e-4f0c-9d3b-8c1f0a7e2d41',
				hint: 'The ID that the Create and Get Many operations return',
			},
		],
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
			carrierField('Leave empty to let Parceleta recognise the carrier from the number'),
			{
				displayName: 'Reference',
				name: 'reference',
				type: 'string',
				default: '',
				placeholder: 'e.g. Order 1042',
				description:
					'Your own name for the parcel, such as an order number. Returned with every update.',
				routing: {
					send: { type: 'body', property: 'reference', value: '={{ $value || undefined }}' },
				},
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
			carrierField('The right carrier, when Parceleta recognised another one'),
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
				routing: {
					send: { type: 'query', property: 'reference', value: '={{ $value || undefined }}' },
				},
			},
			{
				displayName: 'Tracking Number',
				name: 'trackingNumber',
				type: 'string',
				default: '',
				description: 'Only the parcel with this number',
				routing: {
					send: { type: 'query', property: 'trackingNumber', value: '={{ $value || undefined }}' },
				},
			},
		],
	},
	{
		...simplifyField,
		displayOptions: show('create', 'get', 'getAll', 'refresh', 'update'),
		routing: {
			output: {
				postReceive: [
					{
						type: 'setKeyValue',
						enabled: '={{ $value }}',
						properties: Object.fromEntries(
							Object.entries(SIMPLE_FIELDS).map(([name, path]) => [
								name,
								`={{ $responseItem.${path.replace('.', '?.')} ?? null }}`,
							]),
						),
					},
				],
			},
		},
	},
];
