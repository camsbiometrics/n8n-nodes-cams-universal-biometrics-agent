import type { IDataObject, IExecuteFunctions, IHttpRequestOptions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

const DEFAULT_SERVER = 'https://agents.camsbiometrics.com';

/**
 * Calls one Cams Agent tool through the REST API:
 * POST {serverUrl}/api/v1/tools/{tool} with the tool arguments as the JSON body.
 * Spec: https://agents.camsbiometrics.com/openapi.json
 */
export async function camsApiRequest(
	ctx: IExecuteFunctions,
	tool: string,
	args: IDataObject,
	itemIndex: number,
): Promise<unknown> {
	const authentication = ctx.getNodeParameter('authentication', itemIndex, 'apiKey') as string;
	const credentialType = authentication === 'oAuth2' ? 'camsBiometricsOAuth2Api' : 'camsBiometricsApi';
	const credentials = await ctx.getCredentials(credentialType, itemIndex);
	const serverUrl = String(credentials.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '');

	const options: IHttpRequestOptions = {
		method: 'POST',
		url: `${serverUrl}/api/v1/tools/${tool}`,
		headers: { Accept: 'application/json' },
		body: dropEmpty(args),
		json: true,
	};

	let response: unknown;
	try {
		response = await ctx.helpers.httpRequestWithAuthentication.call(ctx, credentialType, options);
	} catch (error) {
		throw new NodeApiError(ctx.getNode(), error as JsonObject, { itemIndex });
	}

	// The API returns a refusal as {"error": ...} with HTTP 200.
	if (response && typeof response === 'object' && !Array.isArray(response)) {
		const body = response as IDataObject;
		if (body.error !== undefined && body.error !== null && body.error !== false) {
			const message =
				typeof body.error === 'string' ? body.error : JSON.stringify(body.error).slice(0, 500);
			throw new NodeOperationError(ctx.getNode(), `Cams ${tool}: ${message}`, { itemIndex });
		}
	}
	return response;
}

function dropEmpty(args: IDataObject): IDataObject {
	const out: IDataObject = {};
	for (const [k, v] of Object.entries(args)) {
		if (v === undefined || v === null || v === '') continue;
		if (Array.isArray(v) && v.length === 0) continue;
		out[k] = v;
	}
	return out;
}

const RECORD_KEYS = [
	'records',
	'logs',
	'attendance',
	'punches',
	'devices',
	'users',
	'employees',
	'summary',
	'client_data',
	'data',
	'items',
	'results',
	'rows',
];

/** Finds the main array of records in a tool result. */
export function findRecords(data: unknown): IDataObject[] | undefined {
	if (Array.isArray(data)) return data as IDataObject[];
	if (!data || typeof data !== 'object') return undefined;
	const obj = data as IDataObject;
	for (const key of RECORD_KEYS) {
		if (Array.isArray(obj[key])) return obj[key] as IDataObject[];
	}
	const arrays = Object.values(obj).filter(
		(v) => Array.isArray(v) && v.length > 0 && v.every((e) => e && typeof e === 'object'),
	);
	if (arrays.length === 1) return arrays[0] as IDataObject[];
	return undefined;
}

/** Turns a tool result into n8n items: one per record when the result holds a list. */
export function toItems(data: unknown, split: boolean): IDataObject[] {
	if (split) {
		const records = findRecords(data);
		if (records) {
			return records.map((r) =>
				r && typeof r === 'object' && !Array.isArray(r) ? r : ({ value: r } as IDataObject),
			);
		}
	}
	if (data && typeof data === 'object' && !Array.isArray(data)) return [data as IDataObject];
	if (Array.isArray(data)) return [{ data } as IDataObject];
	return [{ result: data } as IDataObject];
}
