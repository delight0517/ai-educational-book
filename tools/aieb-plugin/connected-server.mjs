#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { handle } from './server.mjs';
import { connectionTools, createConnections } from './connected-core.mjs';
import { TOOLS } from './lib.mjs';

const call = createConnections();
async function dispatch(msg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string')
    return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid request' } };
  if (msg.id === undefined) return null;
  if (msg.method === 'tools/list') return {
    jsonrpc: '2.0', id: msg.id,
    result: { tools: [...TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })), ...connectionTools] },
  };
  if (msg.method === 'tools/call' && connectionTools.some(t => t.name === msg.params?.name)) {
    try {
      const data = await call(msg.params.name, msg.params.arguments || {});
      return { jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: JSON.stringify(data) }] } };
    } catch (e) {
      return { jsonrpc: '2.0', id: msg.id, result: { isError: true, content: [{ type: 'text', text: e.message }] } };
    }
  }
  return handle(msg);
}
for await (const line of createInterface({ input: process.stdin })) {
  try {
    const response = await dispatch(JSON.parse(line));
    if (response) process.stdout.write(JSON.stringify(response) + '\n');
  } catch {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
  }
}
