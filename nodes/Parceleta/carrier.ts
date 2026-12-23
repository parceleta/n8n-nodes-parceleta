import type { INodeProperties } from 'n8n-workflow';

export const carrierOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['carrier'] } },
		options: [
			{
				name: 'Detect',
				value: 'detect',
				action: 'Detect the carrier of a number',
				description: 'Find which carriers a tracking number can belong to, best match first',
				routing: {
					request: { method: 'GET', url: '/detect' },
					output: { postReceive: [{ type: 'rootProperty', properties: { property: 'candidates' } }] },
				},
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many carriers',
				description: 'Get the carriers and their slugs',
				routing: {
					request: { method: 'GET', url: '/carriers' },
					output: { postReceive: [{ type: 'rootProperty', properties: { property: 'data' } }] },
				},
			},
		],
		default: 'getAll',
	},
];

export const carrierFields: INodeProperties[] = [
	{
		displayName: 'Tracking Number',
		name: 'trackingNumber',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 1Z999AA10123456784',
		displayOptions: { show: { resource: ['carrier'], operation: ['detect'] } },
		routing: { send: { type: 'query', property: 'number' } },
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['carrier'], operation: ['getAll'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['carrier'], operation: ['getAll'], returnAll: [false] } },
		routing: { output: { maxResults: '={{ $value }}' } },
	},
];
