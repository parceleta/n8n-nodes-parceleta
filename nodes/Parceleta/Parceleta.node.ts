import { NodeConnectionTypes, type INodeType, type INodeTypeDescription } from 'n8n-workflow';
import { carrierFields, carrierOperations } from './carrier';
import { API, searchCarriers, searchParcels } from '../shared';
import { parcelFields, parcelOperations } from './parcel';

export class Parceleta implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Parceleta',
		name: 'parceleta',
		icon: {
			light: 'file:../../icons/parceleta.svg',
			dark: 'file:../../icons/parceleta.dark.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Track parcels and read where they are',
		defaults: {
			name: 'Parceleta',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'parceletaApi', required: true }],
		requestDefaults: {
			baseURL: API,
			headers: { Accept: 'application/json' },
		},
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Carrier', value: 'carrier' },
					{ name: 'Parcel', value: 'parcel' },
				],
				default: 'parcel',
			},
			...parcelOperations,
			...parcelFields,
			...carrierOperations,
			...carrierFields,
		],
	};

	methods = { listSearch: { searchParcels, searchCarriers } };
}
