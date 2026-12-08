import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

/**
 * Account API key for the Cams Agent REST API (https://agents.camsbiometrics.com/openapi.json).
 * Keys start with cams_sk_ and are created in the Cams portal under Account > API keys.
 */
export class CamsBiometricsApi implements ICredentialType {
	name = 'camsBiometricsApi';

	displayName = 'Universal Biometrics Agent (Cams Biometrics) API';

	icon: Icon = { light: 'file:../icons/cams.svg', dark: 'file:../icons/cams.dark.svg' };

	documentationUrl =
		'https://github.com/camsbiometrics/n8n-nodes-cams-universal-biometrics-agent#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'cams_sk_...',
			description: 'Create one in the Cams portal under Account > API keys',
		},
		{
			displayName: 'Server URL',
			name: 'serverUrl',
			type: 'string',
			default: 'https://agents.camsbiometrics.com',
			required: true,
			description: 'Your Cams Agent server',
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
			baseURL: '={{$credentials.serverUrl.replace(/\\/+$/, "")}}',
			url: '/api/v1/tools/ping_connection',
			method: 'POST',
			body: {},
		},
	};
}
