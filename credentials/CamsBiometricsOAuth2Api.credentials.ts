import type { ICredentialTestRequest, ICredentialType, Icon, INodeProperties } from 'n8n-workflow';

/**
 * OAuth2 credential for the Cams Agent server (portal OAuth access token for the REST API).
 *
 * The Cams Agent server publishes OAuth discovery metadata:
 *   <server>/.well-known/oauth-protected-resource  -> authorization server https://camsbiometrics.com
 *   https://camsbiometrics.com/.well-known/oauth-authorization-server
 *     authorization_endpoint  https://camsbiometrics.com/oauth/authorize
 *     token_endpoint          https://camsbiometrics.com/oauth/token
 *     registration_endpoint   https://camsbiometrics.com/oauth/register (dynamic client registration)
 *     code_challenge_methods  S256 (PKCE), token_endpoint_auth_methods: none (public client)
 *
 * With `dynamicClientRegistration = true`, n8n reads that metadata from the Server URL and
 * registers its own client, so users only click "Connect". On n8n versions without dynamic
 * client registration, users turn the toggle off and paste a client ID instead.
 */
export class CamsBiometricsOAuth2Api implements ICredentialType {
	name = 'camsBiometricsOAuth2Api';

	extends = ['oAuth2Api'];

	displayName = 'Universal Biometrics Agent (Cams Biometrics) OAuth2 API';

	icon: Icon = { light: 'file:../icons/cams.svg', dark: 'file:../icons/cams.dark.svg' };

	documentationUrl = 'https://github.com/camsbiometrics/n8n-nodes-cams-universal-biometrics-agent#credentials';

	dynamicClientRegistration = true;

	properties: INodeProperties[] = [
		{
			displayName: 'Server URL',
			name: 'serverUrl',
			type: 'string',
			default: 'https://agents.camsbiometrics.com',
			required: true,
			placeholder: 'https://agents.camsbiometrics.com',
			description:
				'Your Cams Agent server. The default is https://agents.camsbiometrics.com.',
		},
		{
			displayName: 'Grant Type',
			name: 'grantType',
			type: 'hidden',
			default: 'pkce',
		},
		{
			displayName: 'Authorization URL',
			name: 'authUrl',
			type: 'hidden',
			default: 'https://camsbiometrics.com/oauth/authorize',
			required: true,
		},
		{
			displayName: 'Access Token URL',
			name: 'accessTokenUrl',
			type: 'hidden',
			default: 'https://camsbiometrics.com/oauth/token',
			required: true,
		},
		{
			displayName: 'Scope',
			name: 'scope',
			type: 'hidden',
			default: 'mcp:read mcp:write',
		},
		{
			displayName: 'Auth URI Query Parameters',
			name: 'authQueryParameters',
			type: 'hidden',
			default: '',
		},
		{
			displayName: 'Authentication',
			name: 'authentication',
			type: 'hidden',
			default: 'body',
		},
	];

	// Calls the ping_connection tool through the Cams Agent REST API.
	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.serverUrl.replace(/\\/+$/, "")}}',
			url: '/api/v1/tools/ping_connection',
			method: 'POST',
			body: {},
		},
	};
}
