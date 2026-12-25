import React, { useEffect, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Button } from './components/ui/button';
import { Badge } from './components/ui/badge';
import { Tabs } from './components/ui/catalog';
import { actionLabel, actionTone, fieldLabel, typeLabel } from './lib/field-labels';
import { formatDateTime } from './lib/format';

type API = <T>(path: string, options?: RequestInit) => Promise<T>;
type Change = {
  id?: string;
  name?: string;
  fields: {
    action: string;
    object_id: string;
    object_type: string;
    actor_key_name?: string;
    actor_key_id?: string;
    actor?: string;
    reason?: string;
    base_rev?: number;
    diff_json?: string;
    base_object?: { name?: string };
  };
  created_at: string;
};

function EvidenceSummary({ fields, en }: { fields: Change['fields']; en: boolean }) {
  if (!fields.diff_json) return null;
  try {
    const diff = JSON.parse(fields.diff_json);
    if (typeof diff.source_ref !== 'string' || typeof diff.observed_at !== 'string' ||
        !Array.isArray(diff.matched_fields) || !Number.isInteger(diff.rev)) return null;
    const matched = diff.matched_fields.map((key: string) => fieldLabel(key, en));
    return (
      <div>
        <div className="audit-change-meta">
          <span>{en ? 'Source' : '来源'} <span className="mono">{diff.source_ref}</span></span>
          <span>·</span>
          <span>
            {en ? 'Observed' : '采集于'}{' '}
            <time dateTime={diff.observed_at} title={diff.observed_at} className="mono">
              {formatDateTime(diff.observed_at, en)}
            </time>
          </span>
          <span>·</span>
          <span>{en ? 'Revision' : '版本'} {fields.base_rev} → {diff.rev}</span>
        </div>
        <div>{en ? 'Matched' : '比对一致'} · {matched.join(en ? ', ' : '、')}</div>
      </div>
    );
  } catch {
    return null;
  }
}

type Context = {
  fields: { key: string; scope: string; owner: string; project?: string; body_md?: string };
  created_at: string;
  source: string;
};
let root: Root | undefined;

export function unmountAudit() {
  if (root) {
    root.unmount();
    root = undefined;
  }
}

export function mountAudit(
  target: Element,
  view: 'changes' | 'contexts',
  api: API,
  open: (id: string, type: string) => void,
  onNavigate?: (next: 'changes' | 'contexts') => void
) {
  unmountAudit();
  root = createRoot(target);
  root.render(<Audit view={view} api={api} open={open} onNavigate={onNavigate} />);
}

function Audit({
  view,
  api,
  open,
  onNavigate,
}: {
  view: 'changes' | 'contexts';
  api: API;
  open: (id: string, type: string) => void;
  onNavigate?: (next: 'changes' | 'contexts') => void;
}) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const tx = (zh: string, english: string) => (en ? english : zh);
  const [key, setKey] = useState('');
  const [type, setType] = useState('');
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const [archived, setArchived] = useState(false);
  const [changes, setChanges] = useState<Change[]>([]);
  const [contexts, setContexts] = useState<Context[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      if (view === 'changes') {
        const query = new URLSearchParams();
        if (key.trim()) query.set('key', key.trim());
        if (type) query.set('object_type', type);
        if (since) query.set('since', new Date(since + 'T00:00:00').toISOString());
        if (until) query.set('until', new Date(until + 'T23:59:59.999').toISOString());
        setChanges(await api<Change[]>('/api/changes?' + query));
      } else {
        setContexts(await api<Context[]>('/api/contexts?archived=' + archived));
      }
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [view, archived]);

  const safeMarkdown = (value: string) => {
    const html = DOMPurify.sanitize(marked.parse(value || '', { async: false }) as string, {
      FORBID_TAGS: ['img', 'iframe', 'form', 'input', 'button', 'style', 'svg', 'math'],
    });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const link of doc.querySelectorAll('a')) {
      try {
        const url = new URL(link.href);
        if (!['http:', 'https:'].includes(url.protocol)) link.removeAttribute('href');
        else {
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        }
      } catch {
        link.removeAttribute('href');
      }
    }
    return doc.body.innerHTML;
  };

  return (
    <>
      <div className="hero">
        <h1>{view === 'changes' ? tx('最近变更', 'Recent changes') : tx('共享上下文', 'Shared context')}</h1>
        <p className="muted">
          {view === 'changes'
            ? tx('按 Key、对象类型和时间查看审计记录。', 'Filter audit records by key, object type and time.')
            : tx('查看 agent 与用户写入的上下文。', 'View context written by agents and users.')}
        </p>
      </div>
      <Tabs
        ariaLabel={tx('变更与上下文视图', 'Changes and context views')}
        value={view}
        onChange={(next) => onNavigate?.(next as 'changes' | 'contexts')}
        items={[
          { value: 'changes', label: tx('最近变更', 'Recent changes') },
          { value: 'contexts', label: tx('共享上下文', 'Shared context') },
        ]}
      />
      {view === 'changes' ? (
        <form
          className="filter-bar"
          onSubmit={(event) => {
            event.preventDefault();
            void load();
          }}
        >
          <input
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder={tx('Key ID 或名称', 'Key ID or name')}
            aria-label={tx('Key ID 或名称', 'Key ID or name')}
          />
          <select
            aria-label={tx('对象类型', 'Object type')}
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            {[
              ['', '全部类型', 'All types'],
              ['host', '主机', 'Host'],
              ['part', '硬件配件', 'Hardware part'],
              ['network', '网段', 'Network'],
              ['service', '服务', 'Service'],
              ['endpoint', '访问入口', 'Endpoint'],
              ['location', '站点', 'Site'],
              ['ip', 'IP 地址', 'IP address'],
            ].map(([value, zh, english]) => (
              <option key={value} value={value}>
                {tx(zh, english)}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label={tx('开始日期', 'Start date')}
            value={since}
            onChange={(event) => setSince(event.target.value)}
          />
          <input
            type="date"
            aria-label={tx('结束日期', 'End date')}
            value={until}
            onChange={(event) => setUntil(event.target.value)}
          />
          <Button type="submit">{tx('筛选', 'Filter')}</Button>
        </form>
      ) : (
        <div className="audit-context-bar">
          <label className="check-row">
            <input
              type="checkbox"
              checked={archived}
              onChange={(event) => setArchived(event.target.checked)}
            />
            <span>{tx('显示已归档', 'Show archived')}</span>
          </label>
        </div>
      )}
      {loading && <div className="notice">{tx('正在加载…', 'Loading…')}</div>}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {!loading &&
        !error &&
        (view === 'changes' ? (
          changes.length ? (
            <section className="section audit-list-card">
              {changes.map((change, index) => {
                const action = change.fields.action || 'update';
                const objectName = change.fields.base_object?.name;
                const actor =
                  change.fields.actor_key_name || change.fields.actor_key_id || change.fields.actor || '—';
                return (
                  <div className="row audit-change-row" key={(change.id || change.fields.object_id) + index}>
                    <div className="row-main">
                      <div className="audit-change-title">
                        <Badge tone={actionTone(action)}>{actionLabel(action, en)}</Badge>
                        {' · '}
                        {objectName && <strong className="audit-object-name">{objectName}</strong>}
                        <span className="mono audit-object-id">{change.fields.object_id}</span>
                      </div>
                      {action === 'verify_evidence' && <EvidenceSummary fields={change.fields} en={en} />}
                      <small className="audit-change-meta">
                        {change.fields.object_type && (
                          <>
                            <span>{typeLabel(change.fields.object_type, en)}</span>
                            <span>·</span>
                          </>
                        )}
                        <span className="mono">{actor}</span>
                        <span>·</span>
                        <span>{action === 'verify_evidence' && en
                          ? 'Independent observations matched the catalog'
                          : change.fields.reason || '—'}</span>
                        <span>·</span>
                        <time dateTime={change.created_at} title={change.created_at} className="mono">
                          {formatDateTime(change.created_at, en)}
                        </time>
                      </small>
                    </div>
                    <Button
                      variant="link"
                      size="compact"
                      className="overview-action-link"
                      onClick={() => open(change.fields.object_id, change.fields.object_type)}
                    >
                      <span>{tx('查看', 'View')}</span>
                      <span className="action-arrow" aria-hidden="true">
                        →
                      </span>
                    </Button>
                  </div>
                );
              })}
            </section>
          ) : (
            <div className="empty">{tx('暂无记录', 'No records yet')}</div>
          )
        ) : contexts.length ? (
          <div className="audit-context-list">
            {contexts.map((context, index) => (
              <article className="detail-entry audit-context-card" key={context.fields.key + index}>
                <div className="audit-context-head">
                  <strong className="mono">{context.fields.key}</strong>
                  {context.fields.scope && <Badge tone="selected">{context.fields.scope}</Badge>}
                  <span className="muted mono">{context.fields.owner}</span>
                </div>
                <small className="muted audit-change-meta">
                  <time dateTime={context.created_at} title={context.created_at} className="mono">
                    {formatDateTime(context.created_at, en)}
                  </time>
                  <span>·</span>
                  <span>{context.source}</span>
                  {context.fields.project && (
                    <>
                      <span>·</span>
                      <span>{context.fields.project}</span>
                    </>
                  )}
                </small>
                <div
                  className="markdown"
                  dangerouslySetInnerHTML={{ __html: safeMarkdown(context.fields.body_md || '') }}
                />
              </article>
            ))}
          </div>
        ) : (
          <div className="empty">{tx('暂无记录', 'No records yet')}</div>
        ))}
    </>
  );
}
