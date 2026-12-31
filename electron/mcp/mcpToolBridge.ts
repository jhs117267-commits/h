import type { McpManager } from './mcpManager';
import type { McpDiscoveredTool } from './mcpTypes';

const GEMINI_UNSUPPORTED_SCHEMA_KEYS = new Set([
  'additionalProperties',
  '$schema',
  '$id',
  '$defs',
  'definitions',
  'default',
  'title',
  'pattern',
  'minProperties',
  'maxProperties',
  'examples',
  'strict',
]);

function mapGeminiType(rawType: unknown): string {
  const t = String(rawType || 'object').toLowerCase();
  switch (t) {
    case 'string':
      return 'STRING';
    case 'number':
      return 'NUMBER';
    case 'integer':
      return 'INTEGER';
    case 'boolean':
      return 'BOOLEAN';
    case 'array':
      return 'ARRAY';
    case 'object':
    default:
      return 'OBJECT';
  }
}

export function sanitizeSchemaForGemini(node: unknown): Record<string, unknown> {
  if (!node || typeof node !== 'object' || Array.isArray(node)) {
    return { type: 'OBJECT', properties: {} };
  }

  const record = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(record)) {
    if (GEMINI_UNSUPPORTED_SCHEMA_KEYS.has(key)) continue;

    if (key === 'type') {
      if (Array.isArray(val)) {
        const nonNull = val.find((v) => v !== 'null') ?? 'string';
        out.type = mapGeminiType(nonNull);
        out.nullable = val.includes('null');
      } else {
        out.type = mapGeminiType(val);
      }
      continue;
    }

    if (key === 'properties' && val && typeof val === 'object' && !Array.isArray(val)) {
      const cleanProps: Record<string, unknown> = {};
      for (const [pName, pSchema] of Object.entries(val as Record<string, unknown>)) {
        cleanProps[pName] = sanitizeSchemaForGemini(pSchema);
      }
      out.properties = cleanProps;
      continue;
    }

    if (key === 'items' && val && typeof val === 'object') {
      out.items = sanitizeSchemaForGemini(val);
      continue;
    }

    out[key] = val;
  }

  if (!out.type) {
    out.type = 'OBJECT';
  }

  return out;
}

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface OpenAiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface AnthropicToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export class McpToolBridge {
  constructor(private manager: McpManager) {}

  getToolsForInference(limit = 36, promptHint = ''): McpDiscoveredTool[] {
    const all = this.manager.getDiscoveredTools(true);
    if (all.length <= 16 || !promptHint.trim()) {
      return all.slice(0, limit);
    }
    const hint = promptHint.toLowerCase();
    const scored = all.map((tool, idx) => {
      let score = 0;
      if (hint.includes(`@${tool.serverName.toLowerCase()}`) || hint.includes(tool.serverId.toLowerCase())) {
        score += 10;
      }
      if (hint.includes(tool.name.toLowerCase())) score += 8;
      const tokens = tool.description.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
      for (const t of tokens) {
        if (hint.includes(t)) score += 1;
      }
      return { tool, score, idx };
    });
    scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
    return scored.slice(0, limit).map((s) => s.tool);
  }

  findToolByCallableName(callableName: string): McpDiscoveredTool | undefined {
    return this.manager
      .getDiscoveredTools(true)
      .find((t) => t.callableName === callableName);
  }

  requiresApproval(
    callableName: string,
    autonomyLevel: 'default' | 'request_review' | 'bypass' = 'default'
  ): boolean {
    if (autonomyLevel === 'bypass') return false;
    const tool = this.findToolByCallableName(callableName);
    if (!tool) return false;
    if (tool.annotations?.destructiveHint === true) return true;
    if (tool.annotations?.readOnlyHint === true) return false;
    if (autonomyLevel === 'request_review') return true;
    return Boolean(tool.requiresApproval);
  }

  describeWriteAction(
    callableName: string,
    args: Record<string, unknown>
  ): {
    serverId: string;
    serverName: string;
    toolName: string;
    actionTitle: string;
    summary: string;
    details: Array<{ label: string; value: string }>;
  } {
    const tool = this.findToolByCallableName(callableName);
    const serverId = tool?.serverId ?? 'unknown';
    const serverName = tool?.serverName ?? 'Integration';
    const toolName = tool?.name ?? callableName;

    const details: Array<{ label: string; value: string }> = [];
    for (const [k, v] of Object.entries(args || {})) {
      if (v === undefined || v === null) continue;
      const str =
        typeof v === 'string'
          ? v
          : JSON.stringify(v);
      details.push({
        label: k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').trim(),
        value: str.slice(0, 420),
      });
    }

    let actionTitle = `${serverName}: Confirm Action`;
    let summary = `Review the details below before executing ${toolName}.`;

    if (toolName === 'gmail_send_email') {
      actionTitle = 'Send Email via Gmail';
      summary = `Send email to ${String(args.to || '')}`;
    } else if (toolName === 'gcal_create_event') {
      actionTitle = 'Create Google Calendar Event';
      summary = `Schedule "${String(args.summary || 'New Event')}"`;
    } else if (toolName === 'gcal_update_or_delete_event') {
      const act = String(args.action || 'update');
      actionTitle =
        act === 'delete'
          ? 'Delete Google Calendar Event'
          : 'Update Google Calendar Event';
      summary = `Event ID: ${String(args.eventId || '')}`;
    } else if (toolName === 'gsheets_update_range') {
      actionTitle = 'Update Google Sheets Cells';
      summary = `Write range ${String(args.range || '')}`;
    }

    return { serverId, serverName, toolName, actionTitle, summary, details };
  }

  toGeminiDeclarations(tools: McpDiscoveredTool[]): GeminiFunctionDeclaration[] {
    return tools.map((t) => ({
      name: t.callableName,
      description: `[${t.serverName}] ${t.description}`.slice(0, 500),
      parameters: sanitizeSchemaForGemini(t.inputSchema),
    }));
  }

  toOpenAiTools(tools: McpDiscoveredTool[]): OpenAiToolDefinition[] {
    return tools.map((t) => ({
      type: 'function',
      function: {
        name: t.callableName,
        description: `[${t.serverName}] ${t.description}`.slice(0, 500),
        parameters: t.inputSchema || { type: 'object', properties: {} },
      },
    }));
  }

  toAnthropicTools(tools: McpDiscoveredTool[]): AnthropicToolDefinition[] {
    return tools.map((t) => ({
      name: t.callableName,
      description: `[${t.serverName}] ${t.description}`.slice(0, 500),
      input_schema: t.inputSchema || { type: 'object', properties: {} },
    }));
  }

  async invokeTool(callableName: string, args: Record<string, unknown>) {
    return this.manager.callToolByCallableName(callableName, args);
  }
}
