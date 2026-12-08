# Universal Biometrics Agent for n8n, powered by Cams Biometrics

`n8n-nodes-cams-universal-biometrics-agent` adds two nodes to n8n:

- **Universal Biometrics Agent**: read attendance logs and summaries, list and manage device users, check device health and open doors on any biometric attendance machine connected to Cams Agent.
- **Universal Biometrics Agent Trigger**: start a workflow on every real-time punch that Cams pushes.

Search **Cams**, **Universal Biometrics** or **attendance** in the nodes panel to find them.

[n8n](https://n8n.io/) is a fair-code licensed workflow automation platform.

## Installation

**Self-hosted n8n:** go to **Settings > Community Nodes > Install**, enter `n8n-nodes-cams-universal-biometrics-agent` and confirm. See the [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/).

**n8n Cloud:** available once n8n verifies the package. Then search **Cams** in the nodes panel.

## Credentials

The node calls the Cams Agent REST API: `POST https://agents.camsbiometrics.com/api/v1/tools/<tool>`, documented at https://agents.camsbiometrics.com/openapi.json. Choose a sign-in method in the node's **Authentication** field.

### API key (recommended)

1. In the Cams portal, open **Account > API keys** and create a key. It starts with `cams_sk_`.
2. In n8n, create a **Universal Biometrics Agent (Cams Biometrics) API** credential and paste the key.
3. Keep **Server URL** as `https://agents.camsbiometrics.com`.

When you save the credential, n8n calls `ping_connection` to check it.

### OAuth2

1. Create a **Universal Biometrics Agent (Cams Biometrics) OAuth2 API** credential.
2. Keep **Server URL** as `https://agents.camsbiometrics.com` and click **Connect my account**.

n8n reads the server's OAuth discovery metadata, registers itself as a client (dynamic client registration) and uses PKCE, so you need no client ID or secret. If your n8n version cannot register clients automatically, use an API key instead.

## Operations

| Resource | Operation | Cams tool and arguments |
| --- | --- | --- |
| Account | Ping | `ping_connection` |
| Account | Get Migration Status | `migration_status`: device (default `ALL`) |
| Attendance | Get Log | `get_attendance_log`: device (default `ALL`), date_from and date_to (`yyyy-MM-dd`, at most 31 days apart), limit up to 500 and offset, or Return All |
| Attendance | Get Summary | `get_attendance_summary`: device, date_from and date_to (at most 366 days apart), limit and offset, or Return All |
| Device | Get Many | `fetch_device_inventory` |
| Device | Check Health | `check_device_health`: device (default `ALL`) |
| Device | Analyze Activity | `analyze_device_activity`: device (default `ALL`) |
| Device | Reset Queue | `reset_device_queue`: device |
| Device | Open Door | `open_door`: device, door_number 1 to 4 |
| User | Get Many | `list_device_users`: device (default `ALL`), reveal_credentials, limit and offset, or Return All |
| User | Find | `find_device_user`: query (user ID or part of a name), optional device, reveal_credentials, include_photo_url |
| User | Add | `add_device_user`: device, user_id, first_name; optional last_name, user_type, templates, photo_base64, photo_url |
| User | Copy Between Devices | `copy_device_users`: target_device; optional source_device, user_ids, include_credentials |
| User | Enroll | `enroll_device_user`: device, user_id, enroll_type (Fingerprint, Face, Card or Password) |
| User | Request Resend | `request_device_user_resend`: device |
| User | List User Devices | `list_user_devices`: employee_code |

Results that hold a list come out as one item per record. Turn off **Options > Split Into Items** to get the full response as one item. **Options > Additional Arguments (JSON)** sends extra arguments to the API unchanged.

The node can also be used as a tool by an n8n AI Agent.

## Trigger

1. Add **Universal Biometrics Agent Trigger** and copy its **Production URL**.
2. In the Cams portal, set that URL as the real-time callback URL for your devices.
3. Activate the workflow.

Cams posts this payload for each punch:

```json
{
  "RealTime": {
    "OperationID": "…",
    "LabelName": "Main Gate",
    "SerialNumber": "…",
    "PunchLog": {
      "Type": "CheckIn",
      "UserId": "101",
      "InputType": "Fingerprint",
      "Temperature": "",
      "FaceMask": "",
      "LogTime": "2026-10-28 09:14:07 GMT +0530"
    },
    "AuthToken": "…",
    "Time": "…"
  }
}
```

Options:

- **Allowed Auth Tokens**: comma-separated AuthToken values. Punches with any other token get HTTP 401 and do not start the workflow.
- **Output > Normalised Punch** (default): `userId`, `direction` (`IN` for CheckIn, BreakIn, OvertimeIn; otherwise `OUT`), `punchType`, `inputType`, `temperature`, `faceMask`, `deviceLabel`, `serialNumber`, `operationId`, `logTime`, `logTimeIso` (for example `2026-10-28T09:14:07+05:30`), `receivedTime` and `raw`.
- **Output > Raw Payload**: the body exactly as Cams sent it.

## Example workflows

- **Real-time punch sync:** Universal Biometrics Agent Trigger → map `userId`, `direction`, `logTimeIso` → ERPNext Employee Checkin, Odoo attendance, Zoho Creator or a spreadsheet.
- **Scheduled collector:** Schedule Trigger (every 15 minutes) → Universal Biometrics Agent, *Attendance > Get Log* with device `ALL`, today's date and Return All → remove duplicates → your HR or payroll app.
- **Device health alert:** Schedule Trigger (hourly) → *Device > Check Health* with `ALL` → IF offline → Slack or email.

## Compatibility

Built with `@n8n/node-cli` 1.5 against `n8n-workflow` 2.x. OAuth2 automatic client registration needs an n8n version that supports `dynamicClientRegistration` on credentials; the API key works on any version.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Cams Biometrics](https://camsbiometrics.com)

## License

[MIT](LICENSE)
