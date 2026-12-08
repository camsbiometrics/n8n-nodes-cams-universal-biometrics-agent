import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

interface CamsPunchLog {
	Type?: string;
	UserId?: string | number;
	InputType?: string;
	Temperature?: string | number;
	FaceMask?: string | boolean;
	LogTime?: string;
}

interface CamsRealTime {
	OperationID?: string;
	LabelName?: string;
	SerialNumber?: string;
	PunchLog?: CamsPunchLog;
	AuthToken?: string;
	Time?: string;
}

export class CamsBiometricsTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Universal Biometrics Agent Trigger',
		name: 'camsBiometricsTrigger',
		icon: { light: 'file:../../icons/cams.svg', dark: 'file:../../icons/cams.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: 'Real-time punches',
		description: 'Starts the workflow on every real-time punch from a biometric device. Powered by Cams Biometrics.',
		defaults: { name: 'Universal Biometrics Agent Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'cams-punch',
			},
		],
		properties: [
			{
				displayName:
					'Copy the Production URL above and set it as the real-time callback URL for your devices in the Cams portal. Cams then posts every punch to this workflow.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Allowed Auth Tokens',
				name: 'allowedAuthTokens',
				type: 'string',
				typeOptions: { password: true },
				default: '',
				description:
					'Comma-separated AuthToken values to accept. Punches with any other AuthToken get a 401 reply and are ignored. Leave empty to accept every punch.',
			},
			{
				displayName: 'Output',
				name: 'output',
				type: 'options',
				options: [
					{
						name: 'Normalised Punch',
						value: 'normalised',
						description: 'User ID, IN/OUT direction, device and ISO time, plus the raw fields',
					},
					{
						name: 'Raw Payload',
						value: 'raw',
						description: 'The request body exactly as Cams sent it',
					},
				],
				default: 'normalised',
			},
		],
	};

	// Cams real-time callbacks are set per device in the Cams portal, so there is nothing to
	// register or remove through an API: the webhook simply exists while the workflow is active.
	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async create(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const body = this.getBodyData() as IDataObject;
		const realTime = (body?.RealTime ?? body?.realTime ?? body) as CamsRealTime;

		const allowed = String(this.getNodeParameter('allowedAuthTokens', '') ?? '')
			.split(',')
			.map((t) => t.trim())
			.filter(Boolean);
		if (allowed.length > 0 && !allowed.includes(String(realTime?.AuthToken ?? ''))) {
			const res = this.getResponseObject();
			res.status(401).json({ status: 'error', message: 'Unknown AuthToken' });
			return { noWebhookResponse: true };
		}

		const output = this.getNodeParameter('output', 'normalised') as string;
		const json = output === 'raw' ? body : normalisePunch(realTime, body);

		return { workflowData: [this.helpers.returnJsonArray([json])] };
	}
}

/** Builds a flat punch record from a Cams RealTime payload. */
export function normalisePunch(rt: CamsRealTime, raw: IDataObject): IDataObject {
	const punch = rt?.PunchLog ?? {};
	const type = String(punch.Type ?? '');
	return {
		userId: punch.UserId === undefined ? '' : String(punch.UserId),
		direction: punchDirection(type),
		punchType: type,
		inputType: punch.InputType ?? null,
		temperature: punch.Temperature ?? null,
		faceMask: punch.FaceMask ?? null,
		deviceLabel: rt?.LabelName ?? '',
		serialNumber: rt?.SerialNumber ?? '',
		operationId: rt?.OperationID ?? '',
		logTime: punch.LogTime ?? '',
		logTimeIso: camsTimeToIso(punch.LogTime),
		receivedTime: rt?.Time ?? '',
		raw,
	};
}

/** CheckIn, BreakIn, OvertimeIn and 0 mean IN; everything else means OUT. */
export function punchDirection(type: string): 'IN' | 'OUT' {
	const t = type.trim();
	return /in$/i.test(t) || t === '0' ? 'IN' : 'OUT';
}

/** "2026-10-28 09:14:07 GMT +0530" -> "2026-10-28T09:14:07+05:30" (no offset -> local time, no suffix). */
export function camsTimeToIso(value: unknown): string {
	const m = String(value ?? '').match(
		/(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?(?:\s*(?:GMT|UTC)?\s*(?:(Z)|([+-])(\d{2}):?(\d{2})))?/,
	);
	if (!m) return '';
	const time = m[2].length === 5 ? `${m[2]}:00` : m[2];
	const offset = m[3] ? 'Z' : m[4] ? `${m[4]}${m[5]}:${m[6]}` : '';
	return `${m[1]}T${time}${offset}`;
}
