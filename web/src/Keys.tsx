import React, { useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from './components/ui/button';
import { Badge, StatusBadge } from './components/ui/badge';
import { CopyButton } from './components/ui/copy-button';
import { openConfirm } from './components/ui/dialog-service';
import { useTranslation } from 'react-i18next';
import { AgentGuide } from './AgentGuide';
import { queryClient } from './lib/query-client';
import { formatDateTime } from './lib/format';

type Key = {
  id: string;
  name: string;
  level: 'read' | 'propose' | 'write';
  issuer_name?: string;
  note?: string;
  created_at?: string;
  expires_at?: string;
  last_used_at?: string;
  revoked_at?: string;
};
type API = <T>(path: string, options?: RequestInit) => Promise<T>;
let root: Root | undefined;

export function unmountKeys() {
  if (root) {
    root.unmount();
    root = undefined;
  }
}

export function mountKeys(target: Element, api: API) {
  unmountKeys();
  root = createRoot(target);
  root.render(
    <QueryClientProvider client={queryClient}>
      <Keys api={api} />
    </QueryClientProvider>
  );
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop" />
        <Dialog.Content className="modal radix-modal">
          <Dialog.Close
            className="modal-close"
            aria-label={document.documentElement.lang.startsWith('en') ? 'Close' : '关闭'}
          >
            ×
          </Dialog.Close>
          <Dialog.Title asChild>
            <h2>{title}</h2>
          </Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Keys({ api }: { api: API }) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const query = useQuery({ queryKey: ['keys'], queryFn: () => api<Key[]>('/api/keys') });
  const [dialog, setDialog] = useState<'create' | 'edit' | 'revoke' | null>(null);
  const [current, setCurrent] = useState<Key | null>(null);
  const [token, setToken] = useState('');
  const [includeToken, setIncludeToken] = useState(false);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [level, setLevel] = useState<'read' | 'propose' | 'write'>('read');
  const [expiry, setExpiry] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const active = (query.data || []).filter((key) => !key.revoked_at);
  const revoked = (query.data || []).filter((key) => key.revoked_at);
  const labels = {
    read: en ? 'Read only' : '只读',
    propose: en ? 'Propose' : '提议',
    write: en ? 'Direct write' : '直接写',
  };
  const levelTone = (lvl: Key['level']) =>
    lvl === 'write' ? 'warning' : lvl === 'propose' ? 'info' : 'neutral';

  const renderTime = (value?: string) =>
    value ? (
      <time dateTime={value} title={value} className="mono">
        {formatDateTime(value, en)}
      </time>
    ) : (
      '—'
    );

  const close = () => {
    setDialog(null);
    setCurrent(null);
    setToken('');
    setIncludeToken(false);
    setError('');
    setBusy(false);
  };

  const startCreate = () => {
    setName('');
    setNote('');
    setLevel('read');
    setExpiry('');
    setToken('');
    setError('');
    setDialog('create');
  };

  const startEdit = (key: Key) => {
    setCurrent(key);
    setName(key.name);
    setNote(key.note || '');
    setLevel(key.level);
    setExpiry(
      key.expires_at
        ? new Date(new Date(key.expires_at).getTime() - new Date(key.expires_at).getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
        : ''
    );
    setError('');
    setDialog('edit');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        name,
        level,
        note,
        expires_at: expiry ? new Date(expiry).toISOString() : '',
      };
      if (dialog === 'create') {
        const result = await api<{ token: string }>('/api/keys', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setToken(result.token);
      } else if (dialog === 'edit' && current) {
        await api('/api/keys/' + encodeURIComponent(current.id) + '/metadata', {
          method: 'PATCH',
          body: JSON.stringify({ name, note, expires_at: payload.expires_at }),
        });
        close();
        void queryClient.invalidateQueries({ queryKey: ['keys'] });
      }
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  const changeLevel = async (key: Key, value: Key['level']) => {
    const confirmed = await openConfirm({
      title: en ? 'Change key access level' : '更改 Key 权限级别',
      target: key.name,
      description: en
        ? `Change ${key.name} to ${labels[value]}?`
        : `将 ${key.name} 的权限改为${labels[value]}？`,
      confirmLabel: en ? 'Confirm change' : '确认更改',
      cancelLabel: en ? 'Cancel' : '取消',
      destructive: value === 'write',
    });
    if (!confirmed) return;
    setError('');
    try {
      await api('/api/keys/' + encodeURIComponent(key.id) + '/level', {
        method: 'PATCH',
        body: JSON.stringify({ level: value }),
      });
      void queryClient.invalidateQueries({ queryKey: ['keys'] });
    } catch (e) {
      setError(String(e));
    }
  };

  const revoke = async () => {
    if (!current) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/keys/' + encodeURIComponent(current.id) + '/revoke', { method: 'POST' });
      close();
      void queryClient.invalidateQueries({ queryKey: ['keys'] });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const row = (key: Key) => (
    <div className="row key-row" key={key.id}>
      <div className="row-main key-row-main">
        <div className="key-row-head">
          <strong className="mono">{key.name}</strong>
          <Badge tone={levelTone(key.level)}>{labels[key.level]}</Badge>
          {key.revoked_at && <StatusBadge status="已吊销" label={en ? 'Revoked' : '已吊销'} />}
        </div>
        <small className="key-meta-line">
          <span>
            {en ? 'Issued by' : '下发人'} <span className="mono">{key.issuer_name || '—'}</span>
          </span>
          <span>·</span>
          <span>
            {en ? 'Note' : '备注'}：{key.note || '—'}
          </span>
        </small>
        <small className="key-meta-line">
          <span>
            {en ? 'Created' : '创建时间'}：{renderTime(key.created_at)}
          </span>
          <span>·</span>
          <span>
            {en ? 'Expires' : '到期时间'}：{renderTime(key.expires_at)}
          </span>
          <span>·</span>
          <span>
            {en ? 'Last used' : '最后使用时间'}：
            {key.last_used_at ? renderTime(key.last_used_at) : en ? 'Never' : '从未'}
          </span>
          {key.revoked_at && (
            <>
              <span>·</span>
              <span>
                {en ? 'Revoked' : '已吊销'}：{renderTime(key.revoked_at)}
              </span>
            </>
          )}
        </small>
      </div>
      {!key.revoked_at && (
        <div className="controls key-row-actions">
          <select
            className="key-level-select"
            aria-label={en ? 'Access level' : '权限级别'}
            value={key.level}
            onChange={(event) => void changeLevel(key, event.target.value as Key['level'])}
          >
            {Object.entries(labels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <Button variant="outline" onClick={() => startEdit(key)}>
            {en ? 'Edit' : '编辑'}
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              setCurrent(key);
              setError('');
              setDialog('revoke');
            }}
          >
            {en ? 'Revoke' : '吊销'}
          </Button>
        </div>
      )}
    </div>
  );

  const snippetKey = includeToken ? token : '<ROLLBOOK_KEY>';
  const snippets = token
    ? {
        [en ? 'CLI environment' : 'CLI 环境变量']: `export ROLLBOOK_URL='${location.origin}'\nexport ROLLBOOK_KEY='${snippetKey}'`,
        'Claude Code（.mcp.json）': JSON.stringify(
          {
            mcpServers: {
              rollbook: {
                type: 'http',
                url: location.origin + '/mcp',
                headers: { Authorization: 'Bearer ' + snippetKey },
              },
            },
          },
          null,
          2
        ),
        'Codex（config.toml）': `[mcp_servers.rollbook]\nurl = ${JSON.stringify(location.origin + '/mcp')}\nhttp_headers = { Authorization = ${JSON.stringify('Bearer ' + snippetKey)} }`,
        'Cursor（mcp.json）': JSON.stringify(
          {
            mcpServers: {
              rollbook: {
                url: location.origin + '/mcp',
                headers: { Authorization: 'Bearer ' + snippetKey },
              },
            },
          },
          null,
          2
        ),
        [en ? 'stdio client (mcp.json)' : 'stdio 客户端（mcp.json）']: JSON.stringify(
          { mcpServers: { rollbook: { command: 'rollbook', args: ['mcp'] } } },
          null,
          2
        ),
      }
    : {};

  return (
    <>
      <div className="hero page-heading">
        <div>
          <h1>{en ? 'Agent access' : 'Agent 接入'}</h1>
          <p className="muted">
            {en ? 'Issue, update or revoke access keys for agents.' : '下发、调整或吊销 agent 使用的访问 key。'}
          </p>
        </div>
        <Button onClick={startCreate}>{en ? 'Create key' : '创建 Key'}</Button>
      </div>
      {error && !dialog && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section className="section">
        <h2>{en ? 'Key management' : 'Key 管理'}</h2>
        {query.isLoading ? (
          <p className="notice">{en ? 'Loading…' : '正在加载…'}</p>
        ) : query.isError ? (
          <p className="error">
            {en ? 'Failed to load' : '加载失败'}{' '}
            <Button variant="outline" onClick={() => query.refetch()}>
              {en ? 'Retry' : '重试'}
            </Button>
          </p>
        ) : active.length ? (
          <div className="key-list">{active.map(row)}</div>
        ) : (
          <div className="empty">{en ? 'No records yet' : '暂无记录'}</div>
        )}
      </section>
      {!!revoked.length && (
        <details className="section">
          <summary>
            {en ? 'Show revoked keys' : '查看已吊销的 Key'} (<span className="tabular-nums">{revoked.length}</span>)
          </summary>
          <div className="key-list">{revoked.map(row)}</div>
        </details>
      )}
      <AgentGuide api={api} en={en} />
      {dialog && (
        <Modal
          title={
            dialog === 'create'
              ? token
                ? en
                  ? 'Key created'
                  : 'Key 已创建'
                : en
                  ? 'Create key'
                  : '创建 Key'
              : dialog === 'edit'
                ? en
                  ? 'Edit key'
                  : '编辑 Key'
                : en
                  ? 'Revoke key'
                  : '吊销 Key'
          }
          onClose={close}
        >
          {dialog === 'revoke' ? (
            <>
              <p className="muted">
                {en ? 'Revoking this key takes effect immediately.' : '吊销后立即失效。'}{' '}
                <strong className="mono">{current?.name}</strong>
              </p>
              {error && <p className="error">{error}</p>}
              <div className="modal-actions">
                <Button variant="outline" onClick={close}>
                  {en ? 'Cancel' : '取消'}
                </Button>
                <Button variant="destructive" loading={busy} onClick={revoke}>
                  {en ? 'Confirm revocation' : '确认吊销'}
                </Button>
              </div>
            </>
          ) : token ? (
            <>
              <p className="muted">
                {en
                  ? 'Copy now. You cannot see this key again after closing.'
                  : '请立即复制。关闭后将无法再次查看。'}
              </p>
              <div className="secret">{token}</div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={includeToken}
                  onChange={(event) => setIncludeToken(event.target.checked)}
                />
                <span>
                  {en
                    ? 'Temporarily include this key in the snippets below'
                    : '临时把此 Key 填入下方配置片段'}
                </span>
              </label>
              <p className="muted">
                {en
                  ? 'Install the Skill at skills/rollbook/SKILL.md. MCP uses Streamable HTTP. Keep snippets containing keys in protected local files.'
                  : '将 Skill 安装到客户端的 skills/rollbook/SKILL.md；MCP 使用 Streamable HTTP。含 Key 的配置片段只存于本机受保护的配置中。'}
              </p>
              {Object.entries(snippets).map(([title, value]) => (
                <div className="setup-block" key={title}>
                  <h3>{title}</h3>
                  <div className="code-panel">
                    <CopyButton
                      value={value}
                      en={en}
                      variant="outline"
                      className="code-copy-button"
                      onCopied={(ok) => {
                        if (!ok) setError(en ? 'Copy failed; copy manually' : '复制失败，请手动复制');
                      }}
                    />
                    <pre className="diff code-pre">{value}</pre>
                  </div>
                </div>
              ))}
              {error && <p className="error">{error}</p>}
              <div className="modal-actions">
                <Button
                  onClick={() => {
                    close();
                    void queryClient.invalidateQueries({ queryKey: ['keys'] });
                  }}
                >
                  {en ? 'Done' : '完成'}
                </Button>
              </div>
            </>
          ) : (
            <form onSubmit={submit}>
              <label>
                {en ? 'Name' : '名称'}
                <input value={name} onChange={(event) => setName(event.target.value)} required />
              </label>
              {dialog === 'create' && (
                <label>
                  {en ? 'Access level' : '权限级别'}
                  <select
                    value={level}
                    onChange={(event) => setLevel(event.target.value as Key['level'])}
                  >
                    {Object.entries(labels).map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                {en ? 'Expiration (optional)' : '到期时间（可选）'}
                <input
                  type="datetime-local"
                  value={expiry}
                  onChange={(event) => setExpiry(event.target.value)}
                />
              </label>
              <label>
                {en ? 'Note (optional)' : '备注（可选）'}
                <textarea value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
              {error && <p className="error">{error}</p>}
              <div className="modal-actions">
                <Button type="button" variant="outline" onClick={close}>
                  {en ? 'Cancel' : '取消'}
                </Button>
                <Button type="submit" loading={busy}>
                  {dialog === 'create' ? (en ? 'Create' : '创建') : en ? 'Save changes' : '保存修改'}
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
