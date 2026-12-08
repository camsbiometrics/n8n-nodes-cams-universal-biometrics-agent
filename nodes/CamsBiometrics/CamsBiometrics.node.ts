import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError, jsonParse } from 'n8n-workflow';

import { camsApiRequest, findRecords, toItems } from './transport';

const MAX_PAGE = 500;
const MAX_LOG_DAYS = 31;
const MAX_SUMMARY_DAYS = 366;
const MAX_RETURN_ALL_PAGES = 200;

const show = (resource: string, operation: string[]) => ({
	show: { resource: [resource], operation },
});

interface DeviceFieldOptions {
	allowAll?: boolean;
	required?: boolean;
	description?: string;
}

const deviceField = (
	resource: string,
	operation: string[],
	opts: DeviceFieldOptions = {},
): INodeProperties => {
	const field: INodeProperties = {
		displayName: 'Device',
		name: 'device',
		type: 'string',
		default: '',
		required: opts.required ?? true,
		placeholder: 'e.g. Main Gate or serial number',
		description: 'Device label, serial number or service tag, as shown by Device > Get Many',
		displayOptions: show(resource, operation),
	};
	if (opts.allowAll) {
		field.default = 'ALL';
		field.placeholder = 'ALL';
		field.description =
			'Device label, serial number or service tag, or ALL for every device on the account';
	}
	if (opts.description) field.description = opts.description;
	return field;
};

const limitFields = (resource: string, operation: string[]): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: show(resource, operation),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		default: 50,
		typeOptions: { minValue: 1, maxValue: MAX_PAGE },
		description: 'Max number of results to return',
		displayOptions: { show: { resource: [resource], operation, returnAll: [false] } },
	},
	{
		displayName: 'Offset',
		name: 'offset',
		type: 'number',
		default: 0,
		typeOptions: { minValue: 0 },
		description: 'Number of records to skip',
		displayOptions: { show: { resource: [resource], operation, returnAll: [false] } },
	},
];

export class CamsBiometrics implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Universal Biometrics Agent',
		name: 'camsBiometrics',
		icon: { light: 'file:../../icons/cams.svg', dark: 'file:../../icons/cams.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Read attendance, manage device users and control any biometric device. Powered by Cams Biometrics.',
		defaults: { name: 'Universal Biometrics Agent' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'camsBiometricsApi',
				required: true,
				displayOptions: { show: { authentication: ['apiKey'] } },
			},
			{
				name: 'camsBiometricsOAuth2Api',
				required: true,
				displayOptions: { show: { authentication: ['oAuth2'] } },
			},
		],
		properties: [
			{
				displayName: 'Authentication',
				name: 'authentication',
				type: 'options',
				options: [
					{ name: 'API Key', value: 'apiKey' },
					{ name: 'OAuth2', value: 'oAuth2' },
				],
				default: 'apiKey',
			},
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Attendance', value: 'attendance' },
					{ name: 'Device', value: 'device' },
					{ name: 'User', value: 'user' },
				],
				default: 'attendance',
			},

			// ---------------- Operations ----------------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				options: [
					{
						name: 'Ping',
						value: 'ping',
						description: 'Check the connection and see which account you are connected as',
						action: 'Ping the connection',
					},
					{
						name: 'Get Migration Status',
						value: 'migrationStatus',
						description: 'Get the migration status of devices',
						action: 'Get migration status',
					},
				],
				default: 'ping',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['attendance'] } },
				options: [
					{
						name: 'Get Log',
						value: 'getLog',
						description: 'Get punch records for a date range',
						action: 'Get attendance log',
					},
					{
						name: 'Get Summary',
						value: 'getSummary',
						description: 'Get an attendance summary per employee',
						action: 'Get attendance summary',
					},
				],
				default: 'getLog',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['device'] } },
				options: [
					{
						name: 'Analyze Activity',
						value: 'analyzeActivity',
						description: 'Analyze recent device activity',
						action: 'Analyze device activity',
					},
					{
						name: 'Check Health',
						value: 'checkHealth',
						description: 'Check whether devices are online and healthy',
						action: 'Check device health',
					},
					{
						name: 'Get Many',
						value: 'getAll',
						description: 'List the devices on the account',
						action: 'Get many devices',
					},
					{
						name: 'Open Door',
						value: 'openDoor',
						description: 'Release a door relay on an access control device',
						action: 'Open a door',
					},
					{
						name: 'Reset Queue',
						value: 'resetQueue',
						description: 'Restart the attendance push queue of a device',
						action: 'Reset device queue',
					},
				],
				default: 'getAll',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['user'] } },
				options: [
					{
						name: 'Add',
						value: 'add',
						description: 'Add a user to a device',
						action: 'Add a user to a device',
					},
					{
						name: 'Copy Between Devices',
						value: 'copy',
						description: 'Copy users from one device to another',
						action: 'Copy users between devices',
					},
					{
						name: 'Enroll',
						value: 'enroll',
						description: 'Start enrolling a fingerprint, face, card or password on a device',
						action: 'Enroll a user credential',
					},
					{
						name: 'Find',
						value: 'find',
						description: 'Find a user by ID or name',
						action: 'Find a user',
					},
					{
						name: 'Get Many',
						value: 'getAll',
						description: 'List the users on a device',
						action: 'Get many users',
					},
					{
						name: 'List User Devices',
						value: 'listDevices',
						description: 'List the devices a user is on',
						action: 'List devices of a user',
					},
					{
						name: 'Request Resend',
						value: 'requestResend',
						description: 'Ask a device to send all its users again',
						action: 'Request a user resend',
					},
				],
				default: 'getAll',
			},

			// ---------------- Account ----------------
			deviceField('account', ['migrationStatus'], { allowAll: true, required: false }),

			// ---------------- Attendance ----------------
			deviceField('attendance', ['getLog', 'getSummary'], { allowAll: true, required: false }),
			{
				displayName: 'Date From',
				name: 'dateFrom',
				type: 'string',
				default: '={{ $today.toFormat("yyyy-MM-dd") }}',
				placeholder: 'yyyy-MM-dd',
				description: 'First day to include, as yyyy-MM-dd',
				displayOptions: show('attendance', ['getLog', 'getSummary']),
			},
			{
				displayName: 'Date To',
				name: 'dateTo',
				type: 'string',
				default: '={{ $today.toFormat("yyyy-MM-dd") }}',
				placeholder: 'yyyy-MM-dd',
				description:
					'Last day to include, as yyyy-MM-dd. At most 31 days after Date From for the log, 366 for the summary.',
				displayOptions: show('attendance', ['getLog', 'getSummary']),
			},
			...limitFields('attendance', ['getLog', 'getSummary']),

			// ---------------- Device ----------------
			deviceField('device', ['checkHealth', 'analyzeActivity'], { allowAll: true, required: false }),
			deviceField('device', ['resetQueue', 'openDoor']),
			{
				displayName: 'Door Number',
				name: 'doorNumber',
				type: 'options',
				options: [
					{ name: 'Door 1', value: 1 },
					{ name: 'Door 2', value: 2 },
					{ name: 'Door 3', value: 3 },
					{ name: 'Door 4', value: 4 },
				],
				default: 1,
				displayOptions: show('device', ['openDoor']),
			},

			// ---------------- User ----------------
			deviceField('user', ['getAll'], { allowAll: true, required: false }),
			deviceField('user', ['add', 'enroll', 'requestResend']),
			{
				displayName: 'Query',
				name: 'query',
				type: 'string',
				default: '',
				required: true,
				description: 'A user ID (exact match) or part of a name, for example ramesh',
				displayOptions: show('user', ['find']),
			},
			{
				displayName: 'User ID',
				name: 'userId',
				type: 'string',
				default: '',
				required: true,
				description: 'The employee or user ID stored on the device. Many terminals accept digits only.',
				displayOptions: show('user', ['add', 'enroll', 'listDevices']),
			},
			{
				displayName: 'First Name',
				name: 'firstName',
				type: 'string',
				default: '',
				required: true,
				displayOptions: show('user', ['add']),
			},
			{
				displayName: 'Credential Type',
				name: 'enrollType',
				type: 'options',
				options: [
					{ name: 'Card', value: 'Card' },
					{ name: 'Face', value: 'Face' },
					{ name: 'Fingerprint', value: 'Fingerprint' },
					{ name: 'Password', value: 'Password' },
				],
				default: 'Fingerprint',
				description: 'What to enroll for the user on the device',
				displayOptions: show('user', ['enroll']),
			},
			{
				displayName: 'Target Device',
				name: 'targetDevice',
				type: 'string',
				default: '',
				required: true,
				description: 'Device label, serial number or service tag to copy users to',
				displayOptions: show('user', ['copy']),
			},
			{
				displayName: 'Source Device',
				name: 'sourceDevice',
				type: 'string',
				default: '',
				description:
					'Device to copy users from. Leave empty to add existing users, listed in User IDs, to the target device.',
				displayOptions: show('user', ['copy']),
			},
			{
				displayName: 'User IDs',
				name: 'userIds',
				type: 'string',
				default: '',
				placeholder: '101, 102, 103',
				description:
					'Comma-separated user IDs. Required when Source Device is empty; otherwise leave empty to copy every user.',
				displayOptions: show('user', ['copy']),
			},
			{
				displayName: 'Include Credentials',
				name: 'includeCredentials',
				type: 'boolean',
				default: true,
				description: 'Whether to copy fingerprints, face data, cards and passwords as well',
				displayOptions: show('user', ['copy']),
			},
			{
				displayName: 'Reveal Credentials',
				name: 'revealCredentials',
				type: 'boolean',
				default: false,
				description:
					'Whether to return card numbers, passwords and templates instead of a presence summary',
				displayOptions: show('user', ['getAll', 'find']),
			},
			...limitFields('user', ['getAll', 'find']),
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: show('user', ['add']),
				options: [
					{
						displayName: 'Last Name',
						name: 'last_name',
						type: 'string',
						default: '',
					},
					{
						displayName: 'Photo (Base64)',
						name: 'photo_base64',
						type: 'string',
						default: '',
						description: 'Face photo as a base64 string',
					},
					{
						displayName: 'Photo URL',
						name: 'photo_url',
						type: 'string',
						default: '',
						description: 'Public URL of a face photo',
					},
					{
						displayName: 'Templates (JSON)',
						name: 'templates',
						type: 'json',
						default: '[]',
						description: 'Biometric templates to load with the user, as JSON',
					},
					{
						displayName: 'User Type',
						name: 'user_type',
						type: 'string',
						default: 'USER',
						description: 'User role on the device. USER is a normal user.',
					},
				],
			},
			{
				displayName: 'Additional Fields',
				name: 'findFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: show('user', ['find']),
				options: [
					{
						displayName: 'Device',
						name: 'device',
						type: 'string',
						default: 'ALL',
						description: 'Limit the search to one device. ALL searches every device.',
					},
					{
						displayName: 'Include Photo URL',
						name: 'include_photo_url',
						type: 'boolean',
						default: false,
						description: 'Whether to return a temporary public link to the photo of a single match',
					},
				],
			},

			// ---------------- Shared options ----------------
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Additional Arguments (JSON)',
						name: 'extraArguments',
						type: 'json',
						default: '{}',
						description:
							'Extra arguments sent to the Cams API as they are. Use for arguments this node does not show yet.',
					},
					{
						displayName: 'Split Into Items',
						name: 'split',
						type: 'boolean',
						default: true,
						description:
							'Whether to output one item per record when the result is a list. Turn off to get the full response as one item.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const options = this.getNodeParameter('options', i, {}) as IDataObject;
				const split = options.split !== false;
				const extra = parseJsonObject(this, options.extraArguments, 'Additional Arguments', i);

				const { tool, args, pageable } = buildCall(this, resource, operation, i);
				Object.assign(args, extra);

				let output: IDataObject[];
				if (pageable && (this.getNodeParameter('returnAll', i, false) as boolean)) {
					const records = await getAll(this, tool, args, i);
					output = split ? records : [{ records, count: records.length }];
				} else {
					const data = await camsApiRequest(this, tool, args, i);
					output = toItems(data, split);
				}

				for (const json of output) returnData.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, {
						itemIndex: i,
						message: error.message,
						description: error.description ?? undefined,
						httpCode: error.httpCode ?? undefined,
					});
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

function buildCall(
	ctx: IExecuteFunctions,
	resource: string,
	operation: string,
	i: number,
): { tool: string; args: IDataObject; pageable?: boolean } {
	const p = (name: string, fallback?: unknown) => ctx.getNodeParameter(name, i, fallback);
	const paging = (): IDataObject =>
		(p('returnAll', false) as boolean)
			? {}
			: { limit: Math.min(MAX_PAGE, p('limit', 50) as number), offset: p('offset', 0) as number };

	switch (`${resource}:${operation}`) {
		case 'account:ping':
			return { tool: 'ping_connection', args: {} };
		case 'account:migrationStatus':
			return { tool: 'migration_status', args: { device: p('device', 'ALL') || 'ALL' } };

		case 'attendance:getLog':
		case 'attendance:getSummary': {
			const isLog = operation === 'getLog';
			const args: IDataObject = { device: p('device', 'ALL') || 'ALL', ...paging() };
			const from = toDay(ctx, p('dateFrom', '') as string, 'Date From', i);
			const to = toDay(ctx, p('dateTo', '') as string, 'Date To', i);
			if (from) args.date_from = from;
			if (to) args.date_to = to;
			if (from && to) checkRange(ctx, from, to, isLog ? MAX_LOG_DAYS : MAX_SUMMARY_DAYS, i);
			return {
				tool: isLog ? 'get_attendance_log' : 'get_attendance_summary',
				args,
				pageable: true,
			};
		}

		case 'device:getAll':
			return { tool: 'fetch_device_inventory', args: {} };
		case 'device:checkHealth':
			return { tool: 'check_device_health', args: { device: p('device', 'ALL') || 'ALL' } };
		case 'device:analyzeActivity':
			return { tool: 'analyze_device_activity', args: { device: p('device', 'ALL') || 'ALL' } };
		case 'device:resetQueue':
			return { tool: 'reset_device_queue', args: { device: p('device') } };
		case 'device:openDoor':
			return {
				tool: 'open_door',
				args: { device: p('device'), door_number: Number(p('doorNumber', 1)) },
			};

		case 'user:getAll':
			return {
				tool: 'list_device_users',
				args: {
					device: p('device', 'ALL') || 'ALL',
					reveal_credentials: p('revealCredentials', false),
					...paging(),
				},
				pageable: true,
			};
		case 'user:find': {
			const fields = p('findFields', {}) as IDataObject;
			return {
				tool: 'find_device_user',
				args: {
					query: p('query'),
					reveal_credentials: p('revealCredentials', false),
					...fields,
					...paging(),
				},
				pageable: true,
			};
		}
		case 'user:add': {
			const fields = { ...(p('additionalFields', {}) as IDataObject) };
			if (typeof fields.templates === 'string') {
				const templates = jsonParse<unknown>(fields.templates || '[]', {
					errorMessage: 'Templates must be valid JSON',
				});
				if (Array.isArray(templates) && templates.length === 0) delete fields.templates;
				else fields.templates = templates as IDataObject;
			}
			return {
				tool: 'add_device_user',
				args: {
					device: p('device'),
					user_id: String(p('userId')),
					first_name: p('firstName'),
					...fields,
				},
			};
		}
		case 'user:copy': {
			const ids = String(p('userIds', '') ?? '')
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean);
			const source = p('sourceDevice', '') as string;
			if (!source && ids.length === 0) {
				throw new NodeOperationError(
					ctx.getNode(),
					'Enter a Source Device, or list the User IDs to add to the target device',
					{ itemIndex: i },
				);
			}
			const args: IDataObject = {
				target_device: p('targetDevice'),
				source_device: source,
				include_credentials: p('includeCredentials', true),
			};
			if (ids.length) args.user_ids = ids;
			return { tool: 'copy_device_users', args };
		}
		case 'user:enroll':
			return {
				tool: 'enroll_device_user',
				args: {
					device: p('device'),
					user_id: String(p('userId')),
					enroll_type: p('enrollType', 'Fingerprint'),
				},
			};
		case 'user:requestResend':
			return { tool: 'request_device_user_resend', args: { device: p('device') } };
		case 'user:listDevices':
			return { tool: 'list_user_devices', args: { employee_code: String(p('userId')) } };
	}

	throw new NodeOperationError(
		ctx.getNode(),
		`Unsupported operation "${operation}" for resource "${resource}"`,
		{ itemIndex: i },
	);
}

/** Pages through a list tool 500 records at a time, using has_more when the API returns it. */
async function getAll(
	ctx: IExecuteFunctions,
	tool: string,
	baseArgs: IDataObject,
	i: number,
): Promise<IDataObject[]> {
	const all: IDataObject[] = [];
	let offset = 0;
	for (let page = 0; page < MAX_RETURN_ALL_PAGES; page++) {
		const data = await camsApiRequest(ctx, tool, { ...baseArgs, limit: MAX_PAGE, offset }, i);
		const records = findRecords(data) ?? [];
		all.push(...records);
		const meta =
			data && typeof data === 'object' && !Array.isArray(data) ? (data as IDataObject) : {};
		const hasMore = meta.has_more ?? meta.hasMore;
		if (hasMore === false || records.length === 0) break;
		if (hasMore !== true && records.length < MAX_PAGE) break;
		const next = meta.next_offset ?? meta.nextOffset;
		offset = typeof next === 'number' && next > offset ? next : offset + records.length;
	}
	return all;
}

function toDay(ctx: IExecuteFunctions, value: string, label: string, i: number): string {
	const text = String(value ?? '').trim();
	if (!text) return '';
	const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
	if (!match || Number.isNaN(Date.parse(match[1]))) {
		throw new NodeOperationError(ctx.getNode(), `${label} must be a date like 2026-10-28`, {
			itemIndex: i,
		});
	}
	return match[1];
}

function checkRange(ctx: IExecuteFunctions, from: string, to: string, maxDays: number, i: number) {
	const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
	if (days < 0) {
		throw new NodeOperationError(ctx.getNode(), 'Date To must not be before Date From', {
			itemIndex: i,
		});
	}
	if (days > maxDays) {
		throw new NodeOperationError(
			ctx.getNode(),
			`Cams allows at most ${maxDays} days per request. Narrow the date range.`,
			{ itemIndex: i },
		);
	}
}

function parseJsonObject(
	ctx: IExecuteFunctions,
	value: unknown,
	label: string,
	i: number,
): IDataObject {
	if (value === undefined || value === null || value === '') return {};
	const parsed =
		typeof value === 'string'
			? jsonParse<unknown>(value, { errorMessage: `${label} must be valid JSON` })
			: value;
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new NodeOperationError(ctx.getNode(), `${label} must be a JSON object`, { itemIndex: i });
	}
	return parsed as IDataObject;
}
