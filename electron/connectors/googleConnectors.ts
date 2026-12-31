import {
  translateGoogleError,
  type GoogleAuthService,
} from '../auth/googleAuth';
import type { McpDiscoveredTool } from '../mcp/mcpTypes';

export type GoogleServiceId =
  | 'gmail'
  | 'google-docs'
  | 'google-calendar'
  | 'google-sheets'
  | 'google-slides'
  | 'google-drive';

export interface GoogleServiceDefinition {
  id: GoogleServiceId;
  name: string;
  scopes: string[];
  tools: McpDiscoveredTool[];
}

function toCallable(serviceId: GoogleServiceId, toolName: string): string {
  return `mcp__${serviceId.replace(/[^a-zA-Z0-9_-]/g, '_')}__${toolName}`.slice(0, 64);
}

export const GOOGLE_SERVICE_DEFINITIONS: Record<
  GoogleServiceId,
  GoogleServiceDefinition
> = {
  gmail: {
    id: 'gmail',
    name: 'Gmail',
    scopes: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
      'https://www.googleapis.com/auth/gmail.send',
    ],
    tools: [
      {
        name: 'gmail_search_messages',
        callableName: toCallable('gmail', 'gmail_search_messages'),
        description:
          'Search Gmail inbox threads/messages using standard Gmail query syntax (e.g. from:, subject:, is:unread) and return subjects, senders, dates, and thread IDs.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Gmail search query (empty string returns recent messages)',
            },
            maxResults: {
              type: 'integer',
              description: 'Maximum results (1-15, default 5)',
            },
          },
          required: ['query'],
        },
        serverId: 'gmail',
        serverName: 'Gmail',
        requiresApproval: false,
      },
      {
        name: 'gmail_read_thread',
        callableName: toCallable('gmail', 'gmail_read_thread'),
        description:
          'Read the full decoded messages inside a Gmail thread by threadId.',
        inputSchema: {
          type: 'object',
          properties: {
            threadId: { type: 'string', description: 'Gmail thread ID' },
          },
          required: ['threadId'],
        },
        serverId: 'gmail',
        serverName: 'Gmail',
        requiresApproval: false,
      },
      {
        name: 'gmail_create_draft',
        callableName: toCallable('gmail', 'gmail_create_draft'),
        description:
          'Save an email draft in Gmail without sending it immediately.',
        inputSchema: {
          type: 'object',
          properties: {
            to: { type: 'string', description: 'Recipient email address' },
            subject: { type: 'string', description: 'Email subject' },
            body: { type: 'string', description: 'Plain text email body' },
            threadId: { type: 'string', description: 'Optional reply thread ID' },
          },
          required: ['to', 'subject', 'body'],
        },
        serverId: 'gmail',
        serverName: 'Gmail',
        requiresApproval: false,
      },
      {
        name: 'gmail_send_email',
        callableName: toCallable('gmail', 'gmail_send_email'),
        description:
          'Send a real email via Gmail. Always requires explicit user approval before dispatch.',
        inputSchema: {
          type: 'object',
          properties: {
            to: { type: 'string', description: 'Recipient email address' },
            subject: { type: 'string', description: 'Email subject' },
            body: { type: 'string', description: 'Plain text email body' },
            threadId: { type: 'string', description: 'Optional reply thread ID' },
          },
          required: ['to', 'subject', 'body'],
        },
        serverId: 'gmail',
        serverName: 'Gmail',
        requiresApproval: true,
      },
    ],
  },
  'google-calendar': {
    id: 'google-calendar',
    name: 'Google Calendar',
    scopes: [
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/calendar.events',
    ],
    tools: [
      {
        name: 'gcal_list_events',
        callableName: toCallable('google-calendar', 'gcal_list_events'),
        description:
          'List upcoming Google Calendar events for a date/time window (defaults to today through +7 days).',
        inputSchema: {
          type: 'object',
          properties: {
            timeMin: {
              type: 'string',
              description: 'ISO-8601 start timestamp (optional)',
            },
            timeMax: {
              type: 'string',
              description: 'ISO-8601 end timestamp (optional)',
            },
            maxResults: {
              type: 'integer',
              description: 'Max events to return (default 15)',
            },
          },
        },
        serverId: 'google-calendar',
        serverName: 'Google Calendar',
        requiresApproval: false,
      },
      {
        name: 'gcal_check_free_busy',
        callableName: toCallable('google-calendar', 'gcal_check_free_busy'),
        description:
          'Check busy intervals on the primary calendar between two ISO timestamps.',
        inputSchema: {
          type: 'object',
          properties: {
            timeMin: { type: 'string', description: 'ISO-8601 start timestamp' },
            timeMax: { type: 'string', description: 'ISO-8601 end timestamp' },
          },
          required: ['timeMin', 'timeMax'],
        },
        serverId: 'google-calendar',
        serverName: 'Google Calendar',
        requiresApproval: false,
      },
      {
        name: 'gcal_create_event',
        callableName: toCallable('google-calendar', 'gcal_create_event'),
        description:
          'Create a new Google Calendar event. Always requires explicit user approval.',
        inputSchema: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: 'Event title' },
            startIso: {
              type: 'string',
              description: 'Start ISO-8601 datetime with offset (e.g. 2026-12-30T10:00:00Z)',
            },
            endIso: {
              type: 'string',
              description: 'End ISO-8601 datetime with offset',
            },
            description: { type: 'string', description: 'Optional event notes' },
            location: { type: 'string', description: 'Optional event location' },
            attendees: {
              type: 'array',
              items: { type: 'string' },
              description: 'Optional list of attendee email addresses',
            },
          },
          required: ['summary', 'startIso', 'endIso'],
        },
        serverId: 'google-calendar',
        serverName: 'Google Calendar',
        requiresApproval: true,
      },
      {
        name: 'gcal_update_or_delete_event',
        callableName: toCallable(
          'google-calendar',
          'gcal_update_or_delete_event'
        ),
        description:
          'Update or delete an existing Google Calendar event by eventId. Always requires explicit user approval.',
        inputSchema: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['update', 'delete'],
              description: 'Whether to update or delete the event',
            },
            eventId: { type: 'string', description: 'Google Calendar event ID' },
            summary: { type: 'string', description: 'Updated event title' },
            startIso: { type: 'string', description: 'Updated ISO start datetime' },
            endIso: { type: 'string', description: 'Updated ISO end datetime' },
            description: { type: 'string', description: 'Updated event description' },
            location: { type: 'string', description: 'Updated location' },
          },
          required: ['action', 'eventId'],
        },
        serverId: 'google-calendar',
        serverName: 'Google Calendar',
        requiresApproval: true,
      },
    ],
  },
  'google-sheets': {
    id: 'google-sheets',
    name: 'Google Sheets',
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets.readonly',
      'https://www.googleapis.com/auth/spreadsheets',
    ],
    tools: [
      {
        name: 'gsheets_inspect_spreadsheet',
        callableName: toCallable('google-sheets', 'gsheets_inspect_spreadsheet'),
        description:
          'Inspect a Google Spreadsheet title, sheet tab names, and row/column sizes by spreadsheetId.',
        inputSchema: {
          type: 'object',
          properties: {
            spreadsheetId: {
              type: 'string',
              description: 'Spreadsheet ID from the Google Sheets URL',
            },
          },
          required: ['spreadsheetId'],
        },
        serverId: 'google-sheets',
        serverName: 'Google Sheets',
        requiresApproval: false,
      },
      {
        name: 'gsheets_read_range',
        callableName: toCallable('google-sheets', 'gsheets_read_range'),
        description:
          'Read cell values from a Google Sheets A1 range (e.g. Sheet1!A1:E20).',
        inputSchema: {
          type: 'object',
          properties: {
            spreadsheetId: { type: 'string', description: 'Spreadsheet ID' },
            range: { type: 'string', description: 'A1 notation range' },
          },
          required: ['spreadsheetId', 'range'],
        },
        serverId: 'google-sheets',
        serverName: 'Google Sheets',
        requiresApproval: false,
      },
      {
        name: 'gsheets_update_range',
        callableName: toCallable('google-sheets', 'gsheets_update_range'),
        description:
          'Write cell values into a Google Sheets A1 range. Always requires explicit user approval.',
        inputSchema: {
          type: 'object',
          properties: {
            spreadsheetId: { type: 'string', description: 'Spreadsheet ID' },
            range: { type: 'string', description: 'Target A1 notation range' },
            values: {
              type: 'array',
              items: {
                type: 'array',
                items: { type: 'string' },
              },
              description: '2D array of rows to write into the range',
            },
          },
          required: ['spreadsheetId', 'range', 'values'],
        },
        serverId: 'google-sheets',
        serverName: 'Google Sheets',
        requiresApproval: true,
      },
    ],
  },
  'google-drive': {
    id: 'google-drive',
    name: 'Google Drive',
    scopes: ['https://www.googleapis.com/auth/drive.readonly'],
    tools: [
      {
        name: 'gdrive_search_files',
        callableName: toCallable('google-drive', 'gdrive_search_files'),
        description:
          'Search files and Google Docs in Google Drive by name or keyword query.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Filename search term or keyword (empty returns recent files)',
            },
            maxResults: {
              type: 'integer',
              description: 'Max files to list (1-20, default 10)',
            },
          },
          required: ['query'],
        },
        serverId: 'google-drive',
        serverName: 'Google Drive',
        requiresApproval: false,
      },
      {
        name: 'gdrive_read_file',
        callableName: toCallable('google-drive', 'gdrive_read_file'),
        description:
          'Read metadata and extract text content from a Google Doc, Google Sheet (CSV), or text/code file in Google Drive.',
        inputSchema: {
          type: 'object',
          properties: {
            fileId: { type: 'string', description: 'Google Drive file ID' },
          },
          required: ['fileId'],
        },
        serverId: 'google-drive',
        serverName: 'Google Drive',
        requiresApproval: false,
      },
    ],
  },
  'google-docs': {
    id: 'google-docs',
    name: 'Google Docs',
    scopes: ['https://www.googleapis.com/auth/drive.readonly'],
    tools: [
      {
        name: 'gdocs_search_and_read',
        callableName: toCallable('google-docs', 'gdocs_search_and_read'),
        description: 'Search and read Google Docs documents from Google Drive.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Document search query' },
          },
        },
        serverId: 'google-docs',
        serverName: 'Google Docs',
        requiresApproval: false,
      },
    ],
  },
  'google-slides': {
    id: 'google-slides',
    name: 'Google Slides',
    scopes: ['https://www.googleapis.com/auth/drive.readonly'],
    tools: [
      {
        name: 'gslides_search_and_read',
        callableName: toCallable('google-slides', 'gslides_search_and_read'),
        description: 'Search and inspect Google Slides decks from Google Drive.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Presentation search query' },
          },
        },
        serverId: 'google-slides',
        serverName: 'Google Slides',
        requiresApproval: false,
      },
    ],
  },
};

export function isGoogleServiceId(id: string): id is GoogleServiceId {
  return (
    id === 'gmail' ||
    id === 'google-docs' ||
    id === 'google-calendar' ||
    id === 'google-sheets' ||
    id === 'google-slides' ||
    id === 'google-drive'
  );
}

function decodeBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64').toString('utf-8');
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPayloadPart[];
}

function extractGmailBody(payload?: GmailPayloadPart): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  if (payload.parts) {
    for (const part of payload.parts) {
      const found = extractGmailBody(part);
      if (found) return found;
    }
  }
  if (payload.body?.data) {
    const decoded = decodeBase64Url(payload.body.data);
    return payload.mimeType?.includes('html') ? stripHtmlTags(decoded) : decoded.trim();
  }
  return '';
}

function encodeRfc2822Raw(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const cleanSubject = /^[\x20-\x7E]*$/.test(params.subject)
    ? params.subject
    : `=?UTF-8?B?${Buffer.from(params.subject, 'utf-8').toString('base64')}?=`;

  const lines = [
    `To: ${params.to.replace(/[\r\n]/g, '')}`,
    `Subject: ${cleanSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.body, 'utf-8').toString('base64'),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function googleFetchJson(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<{ status: number; data: Record<string, unknown>; rawText: string }> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const rawText = await res.text().catch(() => '');
  let data: Record<string, unknown> = {};
  try {
    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }
  return { status: res.status, data, rawText };
}

function extractApiErrorDetail(
  status: number,
  data: Record<string, unknown>,
  rawText: string
): string {
  const errObj = data.error as { message?: string } | undefined;
  return translateGoogleError(status, errObj?.message || rawText);
}

export class GoogleConnectorExecutor {
  constructor(private authService: GoogleAuthService) {}

  async verifyServiceConnection(serviceId: GoogleServiceId): Promise<{
    ok: boolean;
    account?: string;
    latencyMs: number;
    error?: string;
  }> {
    const def = GOOGLE_SERVICE_DEFINITIONS[serviceId];
    const token = await this.authService.getValidAccessToken(def.scopes);
    if (!token) {
      return {
        ok: false,
        latencyMs: 0,
        error: `Sign in and grant ${def.name} permissions first.`,
      };
    }

    const activeUser = this.authService.getActiveUser();
    const start = Date.now();

    if (serviceId === 'gmail') {
      const res = await googleFetchJson(
        'https://gmail.googleapis.com/gmail/v1/users/me/profile',
        token
      );
      const latencyMs = Math.max(1, Date.now() - start);
      if (res.status >= 200 && res.status < 300) {
        return {
          ok: true,
          account: String(res.data.emailAddress || activeUser?.email || ''),
          latencyMs,
        };
      }
      return {
        ok: false,
        latencyMs,
        error: extractApiErrorDetail(res.status, res.data, res.rawText),
      };
    }

    if (serviceId === 'google-calendar') {
      const res = await googleFetchJson(
        'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1',
        token
      );
      const latencyMs = Math.max(1, Date.now() - start);
      if (res.status >= 200 && res.status < 300) {
        const items = Array.isArray(res.data.items)
          ? (res.data.items as Array<{ id?: string }>)
          : [];
        return {
          ok: true,
          account: activeUser?.email || items[0]?.id || 'Google Calendar',
          latencyMs,
        };
      }
      return {
        ok: false,
        latencyMs,
        error: extractApiErrorDetail(res.status, res.data, res.rawText),
      };
    }

    if (serviceId === 'google-sheets') {
      const res = await googleFetchJson(
        'https://sheets.googleapis.com/v4/spreadsheets/__kima_connectivity_probe__',
        token
      );
      const latencyMs = Math.max(1, Date.now() - start);
      // 404 confirms Sheets API is enabled and auth token is accepted for this project
      if ((res.status >= 200 && res.status < 300) || res.status === 404) {
        return {
          ok: true,
          account: activeUser?.email || 'Google Sheets',
          latencyMs,
        };
      }
      return {
        ok: false,
        latencyMs,
        error: extractApiErrorDetail(res.status, res.data, res.rawText),
      };
    }

    // google-drive / google-docs / google-slides
    const res = await googleFetchJson(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
      token
    );
    const latencyMs = Math.max(1, Date.now() - start);
    if (res.status >= 200 && res.status < 300) {
      const userObj = res.data.user as { emailAddress?: string } | undefined;
      return {
        ok: true,
        account: userObj?.emailAddress || activeUser?.email || 'Google Drive',
        latencyMs,
      };
    }
    return {
      ok: false,
      latencyMs,
      error: extractApiErrorDetail(res.status, res.data, res.rawText),
    };
  }

  async invokeTool(
    serviceId: GoogleServiceId,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<{ ok: boolean; outputText: string }> {
    const def = GOOGLE_SERVICE_DEFINITIONS[serviceId];
    const token = await this.authService.getValidAccessToken(def.scopes);
    if (!token) {
      return {
        ok: false,
        outputText: `${def.name} is not authorized yet. Connect ${def.name} in Plugins first.`,
      };
    }

    if (serviceId === 'gmail') {
      return this.runGmailTool(toolName, args, token);
    }
    if (serviceId === 'google-calendar') {
      return this.runCalendarTool(toolName, args, token);
    }
    if (serviceId === 'google-sheets') {
      return this.runSheetsTool(toolName, args, token);
    }
    if (serviceId === 'google-docs') {
      return this.runDriveTool(
        'gdrive_search_files',
        { query: String(args.query || ''), maxResults: 8 },
        token
      );
    }
    if (serviceId === 'google-slides') {
      return this.runDriveTool(
        'gdrive_search_files',
        { query: String(args.query || ''), maxResults: 8 },
        token
      );
    }
    return this.runDriveTool(toolName, args, token);
  }

  private async runGmailTool(
    toolName: string,
    args: Record<string, unknown>,
    token: string
  ): Promise<{ ok: boolean; outputText: string }> {
    if (toolName === 'gmail_search_messages') {
      const q = String(args.query || '').trim();
      const max = Math.min(15, Math.max(1, Number(args.maxResults || 5)));
      const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${max}${
        q ? `&q=${encodeURIComponent(q)}` : ''
      }`;
      const listRes = await googleFetchJson(url, token);
      if (listRes.status < 200 || listRes.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(listRes.status, listRes.data, listRes.rawText),
        };
      }
      const msgs = Array.isArray(listRes.data.messages)
        ? (listRes.data.messages as Array<{ id: string; threadId: string }>)
        : [];
      if (msgs.length === 0) {
        return { ok: true, outputText: 'No matching Gmail messages found.' };
      }

      const details = await Promise.all(
        msgs.slice(0, max).map(async (m) => {
          const d = await googleFetchJson(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
              m.id
            )}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
            token
          );
          const payload = d.data.payload as
            | { headers?: Array<{ name: string; value: string }> }
            | undefined;
          const headers = payload?.headers || [];
          const hdr = (name: string) =>
            headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
          return {
            id: m.id,
            threadId: m.threadId,
            from: hdr('From'),
            subject: hdr('Subject') || '(No subject)',
            date: hdr('Date'),
            snippet: String(d.data.snippet || ''),
          };
        })
      );

      return { ok: true, outputText: JSON.stringify(details, null, 2) };
    }

    if (toolName === 'gmail_read_thread') {
      const threadId = String(args.threadId || '').trim();
      if (!threadId) return { ok: false, outputText: 'threadId is required.' };
      const res = await googleFetchJson(
        `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(
          threadId
        )}?format=full`,
        token
      );
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      const messages = Array.isArray(res.data.messages)
        ? (res.data.messages as Array<{
            id: string;
            payload?: GmailPayloadPart & {
              headers?: Array<{ name: string; value: string }>;
            };
          }>)
        : [];
      const formatted = messages.map((m) => {
        const headers = m.payload?.headers || [];
        const hdr = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
        return {
          id: m.id,
          from: hdr('From'),
          to: hdr('To'),
          date: hdr('Date'),
          subject: hdr('Subject'),
          body: extractGmailBody(m.payload).slice(0, 4000),
        };
      });
      return { ok: true, outputText: JSON.stringify(formatted, null, 2) };
    }

    if (toolName === 'gmail_create_draft' || toolName === 'gmail_send_email') {
      const to = String(args.to || '').trim();
      const subject = String(args.subject || '').trim();
      const body = String(args.body || '');
      const threadId = args.threadId ? String(args.threadId).trim() : undefined;
      if (!to || !subject) {
        return { ok: false, outputText: 'Both recipient "to" and "subject" are required.' };
      }

      const raw = encodeRfc2822Raw({ to, subject, body });
      if (toolName === 'gmail_create_draft') {
        const res = await googleFetchJson(
          'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
          token,
          {
            method: 'POST',
            body: JSON.stringify({
              message: { raw, ...(threadId ? { threadId } : {}) },
            }),
          }
        );
        if (res.status < 200 || res.status >= 300) {
          return {
            ok: false,
            outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
          };
        }
        return {
          ok: true,
          outputText: `Draft created (id: ${String(res.data.id || '')}) to ${to} with subject "${subject}".`,
        };
      }

      const res = await googleFetchJson(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        token,
        {
          method: 'POST',
          body: JSON.stringify({ raw, ...(threadId ? { threadId } : {}) }),
        }
      );
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      return {
        ok: true,
        outputText: `Email sent successfully (messageId: ${String(res.data.id || '')}) to ${to}.`,
      };
    }

    return { ok: false, outputText: `Unknown Gmail tool: ${toolName}` };
  }

  private async runCalendarTool(
    toolName: string,
    args: Record<string, unknown>,
    token: string
  ): Promise<{ ok: boolean; outputText: string }> {
    if (toolName === 'gcal_list_events') {
      const now = new Date();
      const timeMin =
        typeof args.timeMin === 'string' && args.timeMin.trim()
          ? args.timeMin.trim()
          : new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const timeMax =
        typeof args.timeMax === 'string' && args.timeMax.trim()
          ? args.timeMax.trim()
          : new Date(now.getTime() + 7 * 86_400_000).toISOString();
      const max = Math.min(30, Math.max(1, Number(args.maxResults || 15)));

      const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin=${encodeURIComponent(
        timeMin
      )}&timeMax=${encodeURIComponent(timeMax)}&maxResults=${max}`;
      const res = await googleFetchJson(url, token);
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      const items = Array.isArray(res.data.items)
        ? (res.data.items as Array<Record<string, unknown>>)
        : [];
      const compact = items.map((e) => ({
        id: e.id,
        summary: e.summary || '(Untitled event)',
        start: e.start,
        end: e.end,
        location: e.location || '',
        status: e.status,
      }));
      return {
        ok: true,
        outputText:
          compact.length > 0
            ? JSON.stringify(compact, null, 2)
            : 'No calendar events found in that time window.',
      };
    }

    if (toolName === 'gcal_check_free_busy') {
      const timeMin = String(args.timeMin || '').trim();
      const timeMax = String(args.timeMax || '').trim();
      if (!timeMin || !timeMax) {
        return { ok: false, outputText: 'timeMin and timeMax are required.' };
      }
      const res = await googleFetchJson(
        'https://www.googleapis.com/calendar/v3/freeBusy',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            timeMin,
            timeMax,
            items: [{ id: 'primary' }],
          }),
        }
      );
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      return { ok: true, outputText: JSON.stringify(res.data.calendars || {}, null, 2) };
    }

    if (toolName === 'gcal_create_event') {
      const summary = String(args.summary || '').trim();
      const startIso = String(args.startIso || '').trim();
      const endIso = String(args.endIso || '').trim();
      if (!summary || !startIso || !endIso) {
        return {
          ok: false,
          outputText: 'summary, startIso, and endIso are required.',
        };
      }
      const attendees = Array.isArray(args.attendees)
        ? args.attendees.map((email) => ({ email: String(email) }))
        : undefined;
      const res = await googleFetchJson(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            summary,
            description: args.description ? String(args.description) : undefined,
            location: args.location ? String(args.location) : undefined,
            start: { dateTime: startIso },
            end: { dateTime: endIso },
            attendees,
          }),
        }
      );
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      return {
        ok: true,
        outputText: `Created event "${summary}" (${startIso} -> ${endIso}), id: ${String(
          res.data.id || ''
        )}.`,
      };
    }

    if (toolName === 'gcal_update_or_delete_event') {
      const action = String(args.action || '');
      const eventId = String(args.eventId || '').trim();
      if (!eventId) return { ok: false, outputText: 'eventId is required.' };
      const eventUrl = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
        eventId
      )}`;

      if (action === 'delete') {
        const res = await googleFetchJson(eventUrl, token, { method: 'DELETE' });
        if (res.status < 200 || res.status >= 300) {
          return {
            ok: false,
            outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
          };
        }
        return { ok: true, outputText: `Deleted calendar event ${eventId}.` };
      }

      const patchBody: Record<string, unknown> = {};
      if (args.summary) patchBody.summary = String(args.summary);
      if (args.description !== undefined) patchBody.description = String(args.description);
      if (args.location !== undefined) patchBody.location = String(args.location);
      if (args.startIso) patchBody.start = { dateTime: String(args.startIso) };
      if (args.endIso) patchBody.end = { dateTime: String(args.endIso) };

      const res = await googleFetchJson(eventUrl, token, {
        method: 'PATCH',
        body: JSON.stringify(patchBody),
      });
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      return {
        ok: true,
        outputText: `Updated event ${eventId} (${String(res.data.summary || '')}).`,
      };
    }

    return { ok: false, outputText: `Unknown Calendar tool: ${toolName}` };
  }

  private async runSheetsTool(
    toolName: string,
    args: Record<string, unknown>,
    token: string
  ): Promise<{ ok: boolean; outputText: string }> {
    const spreadsheetId = String(args.spreadsheetId || '').trim();
    if (!spreadsheetId) {
      return { ok: false, outputText: 'spreadsheetId is required.' };
    }

    if (toolName === 'gsheets_inspect_spreadsheet') {
      const res = await googleFetchJson(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}?fields=properties.title,sheets(properties(sheetId,title,gridProperties))`,
        token
      );
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      return { ok: true, outputText: JSON.stringify(res.data, null, 2) };
    }

    if (toolName === 'gsheets_read_range') {
      const range = String(args.range || '').trim();
      if (!range) return { ok: false, outputText: 'range is required.' };
      const res = await googleFetchJson(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(range)}`,
        token
      );
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      return { ok: true, outputText: JSON.stringify(res.data, null, 2) };
    }

    if (toolName === 'gsheets_update_range') {
      const range = String(args.range || '').trim();
      const values = Array.isArray(args.values) ? args.values : null;
      if (!range || !values) {
        return { ok: false, outputText: 'range and values 2D array are required.' };
      }
      const res = await googleFetchJson(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
        token,
        {
          method: 'PUT',
          body: JSON.stringify({ range, majorDimension: 'ROWS', values }),
        }
      );
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      return {
        ok: true,
        outputText: `Updated ${String(res.data.updatedCells ?? 0)} cells in ${String(
          res.data.updatedRange ?? range
        )}.`,
      };
    }

    return { ok: false, outputText: `Unknown Sheets tool: ${toolName}` };
  }

  private async runDriveTool(
    toolName: string,
    args: Record<string, unknown>,
    token: string
  ): Promise<{ ok: boolean; outputText: string }> {
    if (toolName === 'gdrive_search_files') {
      const term = String(args.query || '').trim().replace(/'/g, "\\'");
      const max = Math.min(20, Math.max(1, Number(args.maxResults || 10)));
      const q = term
        ? `trashed = false and (name contains '${term}' or fullText contains '${term}')`
        : 'trashed = false';
      const url = `https://www.googleapis.com/drive/v3/files?pageSize=${max}&orderBy=modifiedTime%20desc&q=${encodeURIComponent(
        q
      )}&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)`;
      const res = await googleFetchJson(url, token);
      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(res.status, res.data, res.rawText),
        };
      }
      const files = Array.isArray(res.data.files) ? res.data.files : [];
      return {
        ok: true,
        outputText:
          files.length > 0
            ? JSON.stringify(files, null, 2)
            : 'No matching files found in Google Drive.',
      };
    }

    if (toolName === 'gdrive_read_file') {
      const fileId = String(args.fileId || '').trim();
      if (!fileId) return { ok: false, outputText: 'fileId is required.' };
      const metaRes = await googleFetchJson(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}?fields=id,name,mimeType,size,modifiedTime,webViewLink`,
        token
      );
      if (metaRes.status < 200 || metaRes.status >= 300) {
        return {
          ok: false,
          outputText: extractApiErrorDetail(
            metaRes.status,
            metaRes.data,
            metaRes.rawText
          ),
        };
      }

      const name = String(metaRes.data.name || 'Untitled');
      const mimeType = String(metaRes.data.mimeType || '');

      let content = '';
      if (mimeType === 'application/vnd.google-apps.document') {
        const exp = await googleFetchJson(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}/export?mimeType=text/plain`,
          token
        );
        content = exp.rawText;
      } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
        const exp = await googleFetchJson(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}/export?mimeType=text/csv`,
          token
        );
        content = exp.rawText;
      } else if (mimeType === 'application/vnd.google-apps.presentation') {
        const exp = await googleFetchJson(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}/export?mimeType=text/plain`,
          token
        );
        content = exp.rawText;
      } else if (
        mimeType.startsWith('text/') ||
        mimeType.includes('json') ||
        mimeType.includes('xml') ||
        mimeType.includes('javascript')
      ) {
        const media = await googleFetchJson(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}?alt=media`,
          token
        );
        content = media.rawText;
      } else {
        content = `[Binary or preview-only Drive file (${mimeType}). Link: ${String(
          metaRes.data.webViewLink || ''
        )}]`;
      }

      return {
        ok: true,
        outputText: `File: ${name} (${mimeType})\n\n${content.slice(0, 14000)}`,
      };
    }

    return { ok: false, outputText: `Unknown Drive tool: ${toolName}` };
  }
}
