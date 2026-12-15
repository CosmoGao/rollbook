import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Tabs } from './components/ui/catalog';
import { CopyButton } from './components/ui/copy-button';

type API = <T>(path: string, options?: RequestInit) => Promise<T>;
type ClientKey = 'claude-code' | 'cursor' | 'codex' | 'claude-desktop' | 'cli-curl';
type SnippetBlock = { name: string; value: string };

const placeholder = '<ROLLBOOK_KEY>';

export function AgentGuide({ api, en }: { api: API; en: boolean }) {
  const [client, setClient] = useState<ClientKey>('claude-code');
  const [message, setMessage] = useState('');
  const version = useQuery({
    queryKey: ['agent-version'],
    queryFn: () => api<{ version: string }>('/api/version'),
  });
  const origin = location.origin;
  const endpoint = origin + '/mcp';
  const headers = { Authorization: 'Bearer ' + placeholder };
  const http = { type: 'http', url: endpoint, headers };
  const httpJson = JSON.stringify({ mcpServers: { rollbook: http } }, null, 2);
  const stdioJson = JSON.stringify({ mcpServers: { rollbook: { command: 'rollbook', args: ['mcp'] } } }, null, 2);
  const codexToml = `[mcp_servers.rollbook]\nurl = ${JSON.stringify(endpoint)}\nhttp_headers = { Authorization = ${JSON.stringify('Bearer ' + placeholder)} }`;
  const curlCheck = `curl -sS -X POST ${JSON.stringify(endpoint)} \\\n  -H 'Content-Type: application/json' \\\n  -H 'Accept: application/json' \\\n  -H 'Authorization: Bearer ${placeholder}' \\\n  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;
  const cliProfiles = 'rollbook login\nrollbook --profile home login\nrollbook --profile home mcp';
  const cliEnv = `export ROLLBOOK_URL=${JSON.stringify(origin)}\nexport ROLLBOOK_KEY='${placeholder}'\nrollbook mcp`;

  const clientTabs: { value: ClientKey; label: string }[] = [
    { value: 'claude-code', label: 'Claude Code' },
    { value: 'cursor', label: 'Cursor' },
    { value: 'codex', label: 'Codex' },
    { value: 'claude-desktop', label: 'Claude Desktop' },
    { value: 'cli-curl', label: 'CLI / curl' },
  ];

  const blocksByClient: Record<ClientKey, { hint: React.ReactNode; blocks: SnippetBlock[] }> = {
    'claude-code': {
      hint: en ? (
        <>
          Place in <code>.mcp.json</code>. Skill directory: <code>~/.claude/skills/rollbook/</code> or{' '}
          <code>.claude/skills/rollbook/</code>.
        </>
      ) : (
        <>
          写入项目或用户目录 <code>.mcp.json</code>；Skill 放入 <code>~/.claude/skills/rollbook/</code> 或{' '}
          <code>.claude/skills/rollbook/</code>。
        </>
      ),
      blocks: [
        { name: 'Claude Code · .mcp.json', value: httpJson },
        { name: en ? 'Connectivity check · tools/list' : '连通性自检 · tools/list', value: curlCheck },
      ],
    },
    cursor: {
      hint: en ? (
        <>
          Place in <code>mcp.json</code>. Skill directory: <code>.cursor/skills/rollbook/</code>.
        </>
      ) : (
        <>
          写入 <code>mcp.json</code>；Skill 放入 <code>.cursor/skills/rollbook/</code>。
        </>
      ),
      blocks: [
        { name: 'Cursor · mcp.json', value: httpJson },
        { name: en ? 'Connectivity check · tools/list' : '连通性自检 · tools/list', value: curlCheck },
      ],
    },
    codex: {
      hint: en ? (
        <>
          Add to <code>config.toml</code>. Skill directory: <code>~/.agents/skills/rollbook/</code>.
        </>
      ) : (
        <>
          添加到 <code>config.toml</code>；Skill 放入 <code>~/.agents/skills/rollbook/</code>。
        </>
      ),
      blocks: [
        { name: 'Codex · config.toml', value: codexToml },
        { name: en ? 'Connectivity check · tools/list' : '连通性自检 · tools/list', value: curlCheck },
      ],
    },
    'claude-desktop': {
      hint: en ? (
        <>
          Claude Desktop uses stdio MCP. Install the CLI, run <code>rollbook login</code>, then configure{' '}
          <code>claude_desktop_config.json</code>.
        </>
      ) : (
        <>
          Claude Desktop 使用 stdio MCP：请先安装 CLI 并运行 <code>rollbook login</code>，再配置{' '}
          <code>claude_desktop_config.json</code>。
        </>
      ),
      blocks: [
        { name: 'Claude Desktop · claude_desktop_config.json', value: stdioJson },
        { name: en ? 'Generic stdio MCP JSON' : '通用 stdio MCP JSON', value: stdioJson },
      ],
    },
    'cli-curl': {
      hint: en ? (
        <>
          Generic Streamable HTTP MCP configuration, <code>curl</code> connectivity check, and CLI environment
          variables.
        </>
      ) : (
        <>
          适用于通用 Streamable HTTP 客户端配置、<code>curl</code> 连通性自检及 CLI 环境变量接入。
        </>
      ),
      blocks: [
        { name: en ? 'Generic HTTP MCP JSON' : '通用 HTTP MCP JSON', value: httpJson },
        { name: en ? 'Connectivity check · tools/list' : '连通性自检 · tools/list', value: curlCheck },
        { name: en ? 'Environment variables' : '环境变量', value: cliEnv },
      ],
    },
  };

  const activeClient = blocksByClient[client];
  const onCopied = (ok: boolean) => {
    setMessage(
      ok
        ? en
          ? 'Copied ✓'
          : '已复制 ✓'
        : en
          ? 'Copy failed; select the text manually'
          : '复制失败，请手动选取文本'
    );
  };

  const tag = /^v\d+\.\d+\.\d+$/.test(version.data?.version || '') ? version.data!.version : '';
  const release = tag
    ? `https://github.com/CosmoGao/rollbook/releases/tag/${tag}`
    : 'https://github.com/CosmoGao/rollbook/releases/latest';

  const renderCodeBlock = (block: SnippetBlock) => (
    <div className="setup-block" key={block.name}>
      <h3>{block.name}</h3>
      <div className="code-panel">
        <CopyButton
          value={block.value}
          en={en}
          variant="outline"
          className="code-copy-button"
          onCopied={onCopied}
        />
        <pre className="diff code-pre">{block.value}</pre>
      </div>
    </div>
  );

  return (
    <>
      <section className="section agent-guide">
        <h2>{en ? 'MCP setup' : 'MCP 接入配置'}</h2>
        <p className="muted">
          {en
            ? 'HTTP connects directly to this server with a Bearer key. For stdio only clients, install the CLI, run rollbook login, then start rollbook mcp. Replace the placeholder locally.'
            : 'HTTP 直连当前清册并使用 Bearer Key。仅支持 stdio 的客户端请安装 CLI，执行 rollbook login 后启动 rollbook mcp。请在本机替换占位符。'}
        </p>
        <p className="muted agent-endpoint-line">
          <span>{en ? 'Current endpoint' : '当前端点'}：</span>
          <span className="ip-copy-wrap">
            <code className="mono">{endpoint}</code>
            <CopyButton
              value={endpoint}
              en={en}
              iconOnly
              ariaLabel={(en ? 'Copy ' : '复制 ') + endpoint}
              onCopied={onCopied}
            />
          </span>
        </p>
        <Tabs
          className="agent-client-tabs"
          ariaLabel={en ? 'Client setup' : '客户端配置'}
          items={clientTabs}
          value={client}
          onChange={(value) => setClient(value as ClientKey)}
        />
        <div role="tabpanel" className="agent-tab-panel" data-client={client}>
          <p className="muted agent-client-hint">{activeClient.hint}</p>
          {activeClient.blocks.map(renderCodeBlock)}
        </div>
        <span role="status" className="sr-only">
          {message}
        </span>
      </section>
      <section className="section agent-guide">
        <h2>{en ? 'Install the Rollbook Skill' : '安装 Rollbook Skill'}</h2>
        <p className="muted">
          {en
            ? 'The Skill teaches agents how to search the catalog, follow references, propose changes, and keep secrets out of records. It uses your MCP connection.'
            : 'Skill 指导 Agent 查询清册、追踪引用、提交变更提议和避免记录秘密信息；它使用上面的 MCP 连接。'}
        </p>
        <p>
          <code>skills/rollbook/SKILL.md</code>
        </p>
        <ol>
          <li>
            {en
              ? 'Download the zip and extract its rollbook folder.'
              : '下载 zip 并解压其中的 rollbook 目录。'}
          </li>
          <li>
            {en
              ? 'Copy that folder to the client directory below.'
              : '将该目录复制到下方客户端目录。'}
          </li>
          <li>
            {en
              ? 'Configure MCP above, then restart your client.'
              : '按上面的片段配置 MCP，然后重启客户端。'}
          </li>
        </ol>
        <ul>
          <li>
            Codex: <code>~/.agents/skills/rollbook/</code>
          </li>
          <li>
            Claude Code: <code>~/.claude/skills/rollbook/</code> {en ? 'or' : '或'}{' '}
            <code>.claude/skills/rollbook/</code>
          </li>
          <li>
            Cursor: <code>.cursor/skills/rollbook/</code>
          </li>
          <li>
            Claude Desktop / {en ? 'other clients' : '其他客户端'}:{' '}
            {en
              ? 'Use the client’s skill directory if supported; otherwise use the MCP configuration above.'
              : '若支持 Skill，放入客户端指定的 Skill 目录；否则使用上方 MCP 配置。'}
          </li>
        </ul>
        <a className="primary" href="/api/agent/skill.zip" download="rollbook-skill.zip">
          {en ? 'Download Skill zip' : '下载 Skill zip'}
        </a>
      </section>
      <section className="section agent-guide">
        <h2>{en ? 'Download CLI' : '下载 CLI'}</h2>
        <p className="muted">
          {en
            ? 'Choose the archive for your operating system from the matching GitHub Release.'
            : '在对应 GitHub Release 中选择适合操作系统的安装包。'}
        </p>
        <p>
          <a href={release} target="_blank" rel="noopener noreferrer">
            {tag ? `Rollbook ${tag}` : en ? 'Latest release' : '最新 Release'} ↗
          </a>
        </p>
        {renderCodeBlock({
          name: en ? 'Login and profiles' : '登录与 profile',
          value: cliProfiles,
        })}
        {renderCodeBlock({
          name: en ? 'Environment variables' : '环境变量',
          value: cliEnv,
        })}
      </section>
    </>
  );
}
