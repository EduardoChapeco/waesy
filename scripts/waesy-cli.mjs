#!/usr/bin/env node
/**
 * @waesy/cli — Official Command-Line Interface for Waesy Local Marketplace & Agent Ecosystem
 * Usage:
 *   node scripts/waesy-cli.mjs status [--url https://waesy.com.br]
 *   node scripts/waesy-cli.mjs search "<query>" [--city "<city>"] [--url https://waesy.com.br]
 *   node scripts/waesy-cli.mjs search --query "<query>" [--city "<city>"] [--url https://waesy.com.br]
 *   node scripts/waesy-cli.mjs mcp [tools/list | initialize | ping | call <toolName> --args '<json>'] [--url https://waesy.com.br]
 *   node scripts/waesy-cli.mjs markdown <path> [--url https://waesy.com.br]
 *   node scripts/waesy-cli.mjs audit [<url>]
 */

const args = process.argv.slice(2)
const command = args[0] || 'help'

function getFlag(name, fallback) {
  const idx = args.indexOf(name)
  if (idx !== -1 && args[idx + 1]) return args[idx + 1]
  return fallback
}

const explicitUrlArg = command === 'audit' && args[1] && !args[1].startsWith('--') ? args[1] : undefined
const baseUrl = getFlag('--url', explicitUrlArg || process.env.WAESY_BASE_URL || 'https://waesy.com.br').replace(
  /\/+$/,
  '',
)

async function run() {
  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(
      JSON.stringify(
        {
          cli: '@waesy/cli',
          version: '2.2.0',
          baseUrl,
          commands: {
            status: 'Check Waesy public discovery & API status (GET /api/v1/public/discovery)',
            search: 'Search local offers, stores, and classifieds via MCP (search_catalog_products)',
            mcp: 'Execute MCP Streamable HTTP JSON-RPC 2.0 (initialize, tools/list, ping, call <toolName>)',
            markdown: 'Fetch any public route using Accept: text/markdown content negotiation',
            audit: 'Run agentic discovery & endpoint readiness checks against baseUrl',
          },
        },
        null,
        2,
      ),
    )
    return
  }

  if (command === 'status') {
    const res = await fetch(`${baseUrl}/api/v1/public/discovery`, {
      headers: { Accept: 'application/json' },
    })
    const body = await res.json()
    console.log(JSON.stringify({ status: res.status, data: body }, null, 2))
    return
  }

  if (command === 'search') {
    const positionalQuery = args[1] && !args[1].startsWith('--') ? args[1] : ''
    const query = getFlag('--query', positionalQuery)
    const city = getFlag('--city', undefined)
    const res = await fetch(`${baseUrl}/api/mcp/v1/tools/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'search_catalog_products',
          arguments: { query, city, limit: 10 },
        },
      }),
    })
    const body = await res.json()
    console.log(JSON.stringify(body, null, 2))
    return
  }

  if (command === 'mcp') {
    const sub = args[1] || 'tools/list'
    const isCall = sub === 'call'
    const method = isCall ? 'tools/call' : sub
    let params = {}
    if (isCall) {
      const toolName = args[2]
      if (!toolName || toolName.startsWith('--')) {
        throw new Error('Usage: mcp call <toolName> [--args \'{"query":"..."}\']')
      }
      const rawArgs = getFlag('--args', '{}')
      let parsedArgs = {}
      try {
        parsedArgs = JSON.parse(rawArgs)
      } catch {
        throw new Error(`Invalid JSON for --args: ${rawArgs}`)
      }
      params = { name: toolName, arguments: parsedArgs }
    }
    const res = await fetch(`${baseUrl}/api/mcp/v1/tools/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method,
        params,
      }),
    })
    const body = await res.json()
    console.log(JSON.stringify(body, null, 2))
    return
  }

  if (command === 'markdown') {
    const targetPath = args[1] || '/'
    const normalizedPath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`
    const res = await fetch(`${baseUrl}${normalizedPath}`, {
      headers: { Accept: 'text/markdown' },
    })
    const text = await res.text()
    console.log(`HTTP ${res.status} | Content-Type: ${res.headers.get('content-type')} | Vary: ${res.headers.get('vary')}\n`)
    console.log(text)
    return
  }

  if (command === 'audit') {
    const endpoints = [
      { path: '/llms.txt', accept: 'text/plain' },
      { path: '/.well-known/mcp.json', accept: 'application/json' },
      { path: '/.well-known/agent-instructions.md', accept: 'text/markdown' },
      { path: '/api/v1/public/discovery', accept: 'application/json' },
      { path: '/api/webmcp.json', accept: 'application/json' },
      { path: '/api/openapi.json', accept: 'application/json' },
      { path: '/', accept: 'text/markdown' },
    ]
    const checks = await Promise.all(
      endpoints.map(async (ep) => {
        try {
          const res = await fetch(`${baseUrl}${ep.path}`, { headers: { Accept: ep.accept } })
          return {
            path: ep.path,
            status: res.status,
            ok: res.ok,
            contentType: res.headers.get('content-type'),
          }
        } catch (err) {
          return {
            path: ep.path,
            status: 0,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          }
        }
      }),
    )
    const passed = checks.filter((c) => c.ok).length
    console.log(JSON.stringify({ baseUrl, passed, total: checks.length, checks }, null, 2))
    if (passed < checks.length) process.exitCode = 1
    return
  }

  console.error(
    JSON.stringify({
      error: {
        code: 'UNKNOWN_CLI_COMMAND',
        message: `Unknown command '${command}'. Run with 'help' for usage.`,
      },
    }),
  )
  process.exitCode = 1
}

run().catch((err) => {
  console.error(
    JSON.stringify({
      error: {
        code: 'CLI_EXECUTION_ERROR',
        message: err instanceof Error ? err.message : String(err),
      },
    }),
  )
  process.exitCode = 1
})
