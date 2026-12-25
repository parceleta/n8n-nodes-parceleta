import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class ParceletaApi implements ICredentialType {
	name = 'parceletaApi';

	displayName = 'Parceleta API';

	icon: Icon = {
		light: 'file:../icons/parceleta.svg',
		dark: 'file:../icons/parceleta.dark.svg',
	};

	documentationUrl =
		'https://github.com/parceleta/n8n-nodes-parceleta?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'e.g. pt_sk_...',
			description: 'Create one in the Parceleta dashboard under Developers',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.parceleta.dev/api/v1',
			url: '/usage',
			method: 'GET',
		},
	};
}
