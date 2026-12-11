/**
 * Floo MCP Tools - Node.js Implementation
 * Integrated for weam-node MCP server
 *
 * Floo exposes its own remote MCP server (Streamable HTTP) at
 * https://api.getfloo.com/mcp, authenticated with the user's Floo API key
 * as a Bearer token. Instead of hand-writing a wrapper per Floo tool, these
 * tools proxy that server: `floo_list_tools` discovers the tools Floo
 * currently offers and `floo_call_tool` invokes one of them by name, so new
 * Floo tools work here without a code change.
 * Docs: https://getfloo.com/docs/guides/mcp
 */

const axios = require('axios');
const User = require('../models/user');
const { decryptedData } = require('../utils/helper');

const FLOO_MCP_URL = process.env.FLOO_MCP_URL || 'https://api.getfloo.com/mcp';

/**
 * Get the Floo API key from the user's MCP data, falling back to the
 * FLOO_KEY environment variable for single-user/self-hosted setups.
 * @param {string} userId - User ID
 * @returns {Promise<string|null>} API key, or null if not configured
 */
async function getFlooApiKey(userId) {
    if (userId) {
        try {
            const user = await User.findById(userId);
            if (user && user.mcpdata && user.mcpdata.FLOO && user.mcpdata.FLOO.api_key) {
                return decryptedData(user.mcpdata.FLOO.api_key);
            }
        } catch (error) {
            console.error('Error fetching Floo config:', error.message);
        }
    }
    return process.env.FLOO_KEY || null;
}

/**
 * Parse a Streamable HTTP MCP response body, which may be plain JSON or an
 * SSE stream of `data:` lines, and return the JSON-RPC message for `id`.
 */
function parseMcpResponse(data, id) {
    if (data && typeof data === 'object') {
        return data;
    }
    const messages = String(data)
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => {
            try {
                return JSON.parse(line.slice(5).trim());
            } catch {
                return null;
            }
        })
        .filter(Boolean);
    return messages.find((message) => message.id === id) || messages[messages.length - 1] || null;
}

async function postJsonRpc(apiKey, payload, sessionId) {
    const headers = {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream'
    };
    if (sessionId) {
        headers['Mcp-Session-Id'] = sessionId;
    }
    const response = await axios.post(FLOO_MCP_URL, payload, {
        headers,
        timeout: 60000,
        // Keep the raw body so SSE responses can be parsed above.
        transformResponse: [(data) => data],
        validateStatus: (status) => status < 500
    });
    return {
        status: response.status,
        sessionId: response.headers['mcp-session-id'] || sessionId,
        message: parseMcpResponse(response.data, payload.id)
    };
}

/**
 * Run one JSON-RPC request against Floo's MCP server, performing the
 * initialize handshake first (and echoing any session id it assigns).
 */
async function callFlooMcp(apiKey, method, params) {
    const init = await postJsonRpc(apiKey, {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'weam-mcp-server', version: '1.0.0' }
        }
    });
    if (init.status === 401 || init.status === 403) {
        throw new Error('Floo rejected the API key. Please reconnect your Floo integration with a valid API key.');
    }
    if (!init.message || init.message.error) {
        throw new Error(`Floo MCP initialize failed: ${init.message?.error?.message || `HTTP ${init.status}`}`);
    }

    await postJsonRpc(apiKey, { jsonrpc: '2.0', method: 'notifications/initialized' }, init.sessionId);

    const result = await postJsonRpc(apiKey, {
        jsonrpc: '2.0',
        id: 2,
        method,
        params: params || {}
    }, init.sessionId);
    if (!result.message || result.message.error) {
        throw new Error(`Floo MCP ${method} failed: ${result.message?.error?.message || `HTTP ${result.status}`}`);
    }
    return result.message.result;
}

const NOT_CONFIGURED = 'Error: Floo API key not found. Please configure your Floo integration in your profile settings.';

/**
 * List the tools offered by Floo's MCP server for this user.
 * @param {string} userId - User ID to get API key from
 * @returns {Promise<string>} JSON list of Floo tools (name, description, input schema)
 */
async function listFlooTools(userId = null) {
    const apiKey = await getFlooApiKey(userId);
    if (!apiKey) {
        return NOT_CONFIGURED;
    }
    const result = await callFlooMcp(apiKey, 'tools/list');
    const tools = (result && result.tools) || [];
    return JSON.stringify(tools, null, 2);
}

/**
 * Call one tool on Floo's MCP server by name.
 * @param {string} userId - User ID to get API key from
 * @param {string} toolName - Name of the Floo tool (see floo_list_tools)
 * @param {Object} toolArguments - Arguments matching that tool's input schema
 * @returns {Promise<string>} The tool result as text/JSON
 */
async function callFlooTool(userId = null, toolName, toolArguments = {}) {
    const apiKey = await getFlooApiKey(userId);
    if (!apiKey) {
        return NOT_CONFIGURED;
    }
    if (!toolName) {
        return 'Error: tool_name is required. Use floo_list_tools to see the available Floo tools.';
    }
    const result = await callFlooMcp(apiKey, 'tools/call', {
        name: toolName,
        arguments: toolArguments || {}
    });
    const text = ((result && result.content) || [])
        .filter((item) => item.type === 'text')
        .map((item) => item.text)
        .join('\n');
    return text || JSON.stringify(result, null, 2);
}

module.exports = {
    listFlooTools,
    callFlooTool
};
