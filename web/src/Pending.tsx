import React, { useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Button } from './components/ui/button';
import { Badge } from './components/ui/badge';
import * as Dialog from '@radix-ui/react-dialog';
import { Tabs, SkeletonRows } from './components/ui/catalog';
import { openPrompt } from './components/ui/dialog-service';
import { showToast } from './components/ui/toast';
import { useTranslation } from 'react-i18next';
import { proposalConflictLabels, proposalDiffItems, proposalTitle } from './proposal-summary';
import { queryClient } from './lib/query-client';
import { typeLabel } from './lib/field-labels';

type Asset = { id: string; type: string; name: string; fields?: Record<string, any>; verified_at?: string };
type API = <T>(path: string, options?: RequestInit) => Promise<T>;
let root: Root | undefined;

type BatchError = string | { message: string; fields?: { reason: string; references?: string[] }[] };

function isRetirement(item: Asset) {
  return item.fields?.action === 'move_parts' && item.fields.object_type === 'host';
}

function batchFailure(error?: BatchError) {
  if (!error || typeof error === 'string') return error || '';
  if (!error.fields?.length) return error.message;
  return error.fields.map(({ reason, references }) => [reason, ...(references || [])].join(' · ')).join('\n');
}

export function unmountPending() {
  if (root) {
    root.unmount();
    root = undefined;
  }
}

export function mountPending(
  target: Element,
  api: API,
  onOpen: (id: string, type: string) => void,
  onNavigate: (view: string) => void,
  tab: string
) {
  unmountPending();
  root = createRoot(target);
  root.render(
    <QueryClientProvider client={queryClient}>
      <Pending api={api} onOpen={onOpen} onNavigate={onNavigate} tab={tab} />
    </QueryClientProvider>
  );
}

function Pending({
  api,
  onOpen,
  onNavigate,
  tab,
}: {
  api: API;
  onOpen: (id: string, type: string) => void;
  onNavigate: (view: string) => void;
  tab: string;
}) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const [confirmReject, setConfirmReject] = useState(false);

  const proposals = useQuery({
    queryKey: ['pending', 'proposals'],
    queryFn: () => api<Asset[]>('/api/changes?state=' + encodeURIComponent('待确认')),
    enabled: true,
  });
  const unverified = useQuery({
    queryKey: ['pending', 'unverified'],
    queryFn: () => api<Asset[]>('/api/assets/unverified'),
    enabled: true,
  });
  const outdated = useQuery({
    queryKey: ['pending', 'outdated'],
    queryFn: () => api<Asset[]>('/api/versions/outdated'),
    enabled: true,
  });
  const alerts = useQuery({
    queryKey: ['pending', 'alerts'],
    queryFn: () => api<{ enabled: boolean; webhook_url?: string; format?: string }>('/api/versions/alerts'),
    enabled: true,
  });
  const query = tab === 'pending' ? proposals : tab === 'unverified' ? unverified : outdated;

  const includesRetirement =
    tab === 'pending' && proposals.data?.some((item) => selected.includes(item.id) && isRetirement(item));
  const retirementImpact = en
    ? 'Permanent retirement cancels all current plans for the device and releases its reservations. IPs and services stay unchanged.'
    : '批准后设备永久退役，取消该机当前所有季度计划并释放预留。IP 和服务保持不变。';

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['pending'] });
    void queryClient.invalidateQueries({ queryKey: ['pending-count'] });
    void queryClient.invalidateQueries({ queryKey: ['overview'] });
  };

  const action = async (path: string, body?: unknown) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await api<any>(path, { method: 'POST', body: body ? JSON.stringify(body) : '{}' });
      if (Array.isArray(result?.results)) {
        setMessage(
          result.results
            .map((item: any) =>
              item.ok
                ? `${item.id}: ${en ? 'Success' : '成功'}`
                : `${item.id}: ${en ? 'Failed' : '失败'} ${batchFailure(item.error)}`
            )
            .join('\n')
        );
      }
      refresh();
      return result;
    } catch (error) {
      setMessage(String(error instanceof Error ? error.message : error));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const verifyPresets = en
    ? ['Routine inspection', 'On-site verification', 'Change review']
    : ['例行巡检', '现场核实', '变更复核'];

  const promptVerify = async (title: string, description: string, ids: string[], withRelated = false) => {
    const reason = await openPrompt({
      title,
      description,
      label: en ? 'Reason for verification' : '核实原因',
      placeholder: en ? 'Reason for verification' : '核实原因',
      required: true,
      confirmLabel: en ? 'Confirm verification' : '确认核实',
      cancelLabel: en ? 'Cancel' : '取消',
      presets: verifyPresets,
    });
    if (!reason) return false;
    const payload = withRelated ? { ids, with_related: true, reason } : { ids, reason };
    const result = await action('/api/assets/verify-batch', payload);
    return !!result;
  };

  const pick = (id: string, checked: boolean) =>
    setSelected((value) => (checked ? [...value, id] : value.filter((item) => item !== id)));

  return (
    <>
      <div className="hero">
        <h1>{en ? 'To do' : '待处理'}</h1>
        <p className="muted">
          {en
            ? 'Review proposals, verify assets and check new versions.'
            : '待确认、待核实和有新版本集中处理。'}
        </p>
      </div>
      <Tabs
        value={tab}
        onChange={(value) => {
          setSelected([]);
          setFilter('');
          onNavigate(value);
        }}
        items={[
          { value: 'pending', label: en ? 'Pending review' : '待确认', count: proposals.data?.length || 0 },
          { value: 'unverified', label: en ? 'Needs verification' : '待核实', count: unverified.data?.length || 0 },
          { value: 'outdated', label: en ? 'New versions' : '有新版本', count: outdated.data?.length || 0 },
        ]}
      />
      <div className="filter-toolbar pending-toolbar">
        <div className="filter-fields">
          <input
            type="search"
            aria-label={en ? 'Filter records' : '筛选记录'}
            placeholder={en ? 'Filter records' : '筛选记录'}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </div>
        <div className="controls pending-batch">
          {tab === 'pending' && (
            <>
              <Button
                variant="outline"
                disabled={busy || !selected.length}
                aria-describedby={includesRetirement ? 'batch-retirement' : undefined}
                onClick={async () => {
                  const result = await action('/api/changes/batch', { ids: selected, action: 'approve' });
                  if (result) setSelected([]);
                }}
              >
                {en ? 'Approve selected' : '批量批准'}
              </Button>
              <Button
                variant="outline-danger"
                disabled={busy || !selected.length}
                onClick={() => setConfirmReject(true)}
              >
                {en ? 'Reject selected' : '批量驳回'}
              </Button>
            </>
          )}
          {tab === 'unverified' && (
            <Button
              variant="outline"
              disabled={busy || !selected.length}
              onClick={async () => {
                const ok = await promptVerify(
                  en ? 'Verify selected' : '批量核实所选',
                  en ? `Verify ${selected.length} selected assets.` : `核实所选 ${selected.length} 项资产。`,
                  selected
                );
                if (ok) setSelected([]);
              }}
            >
              {en ? 'Verify selected' : '批量核实所选'}
            </Button>
          )}
          {tab === 'outdated' && (
            <Button variant="outline" disabled={busy} onClick={() => void action('/api/versions/check')}>
              {en ? 'Check now' : '立即检查'}
            </Button>
          )}
        </div>
      </div>
      {includesRetirement && (
        <p className="error" role="status" id="batch-retirement">
          {en ? 'Selection includes retirement. ' : '所选项包含整机退役。'}{retirementImpact}
        </p>
      )}
      <Dialog.Root open={confirmReject} onOpenChange={setConfirmReject}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-backdrop" />
          <Dialog.Content
            className="modal radix-modal batch-confirm"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              document.getElementById('pending-reject-cancel')?.focus();
            }}
          >
            <Dialog.Close className="modal-close" aria-label={en ? 'Close' : '关闭'}>
              ×
            </Dialog.Close>
            <Dialog.Title asChild>
              <h2>{en ? 'Reject selected' : '批量驳回'}</h2>
            </Dialog.Title>
            <Dialog.Description className="muted">
              {en
                ? `Reject ${selected.length} selected proposals?`
                : `确认驳回所选 ${selected.length} 项变更？`}
            </Dialog.Description>
            <div className="modal-actions">
              <Button
                id="pending-reject-cancel"
                variant="outline"
                onClick={() => setConfirmReject(false)}
              >
                {en ? 'Cancel' : '取消'}
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  const result = await action('/api/changes/batch', { ids: selected, action: 'reject' });
                  if (result) setSelected([]);
                  setConfirmReject(false);
                }}
              >
                {en ? 'Confirm rejection' : '确认驳回'}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {message && (
        <p className="error" role="alert">
          {message}
        </p>
      )}
      {query.isLoading ? (
        <SkeletonRows />
      ) : query.isError ? (
        <div className="error" role="alert">
          {en ? 'Failed to load' : '加载失败'}{' '}
          <Button variant="outline" onClick={() => query.refetch()}>
            {en ? 'Retry' : '重试'}
          </Button>
        </div>
      ) : null}
      {tab === 'pending' && !query.isLoading && !query.isError && (
        <>
          {!proposals.data?.length ? (
            <div className="empty">{en ? 'No records yet' : '暂无记录'}</div>
          ) : (
            proposals.data
              .filter((item) =>
                (proposalTitle(item, en) + ' ' + item.id + ' ' + JSON.stringify(item.fields || {}))
                  .toLocaleLowerCase()
                  .includes(filter.toLocaleLowerCase())
              )
              .map((item) => {
                const fields = item.fields || {};
                return (
                  <section className="section" key={item.id}>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={selected.includes(item.id)}
                        onChange={(event) => pick(item.id, event.target.checked)}
                      />
                      <strong>{proposalTitle(item, en)}</strong>
                    </label>
                    <p className="muted">
                      {fields.actor} · {fields.reason}
                      {fields.current_rev != null && fields.base_rev != null && (
                        <>
                          {' · '}
                          {en ? 'Version' : '版本'}{' '}
                          <span className="mono">
                            {fields.base_rev} → {fields.current_rev}
                          </span>
                        </>
                      )}
                    </p>
                    {fields.action === 'change_plan' && fields.candidate && (
                      <p>
                        {[fields.candidate.part?.model, ...Object.values(fields.candidate.part?.specs || {})].join(' · ')}
                        {' · '}{en ? 'Check the unit and compatibility before approving.' : '批准前请人工核对实物与兼容性。'}
                      </p>
                    )}
                    {isRetirement(item) && (
                      <p className="error" id={'retirement-' + item.id}>{retirementImpact}</p>
                    )}
                    {fields.action === 'save_part' && fields.base_object?.quantity > 1 && (
                      <p className="muted">{en ? 'Purchase changes affect all units' : '采购信息变更会影响整套配件'} · {fields.base_object.purchase_id} × {fields.base_object.quantity}</p>
                    )}
                    {!!fields.conflicts?.length && (
                      <p className="error">
                        {en ? 'Conflicts: ' : '冲突字段：'}
                        {proposalConflictLabels(fields.conflicts, en).join(en ? ', ' : '、')}
                      </p>
                    )}
                    <ul className="proposal-diff">
                      {proposalDiffItems(item, en).map((entry, index) => (
                        <li
                          key={`${entry.key}-${index}`}
                          className={'proposal-diff-row' + (entry.conflict ? ' is-conflict' : '')}
                          data-diff-kind={entry.kind}
                        >
                          {entry.kind === 'empty' ? (
                            <span className="muted">{entry.label}</span>
                          ) : entry.kind === 'delete' ? (
                            <>
                              <span className="diff-field">{entry.label}</span>
                              <span className="diff-sep" aria-hidden="true">
                                {' '}
                              </span>
                              <span className="diff-values">
                                <del className={'diff-old' + (entry.mono ? ' mono' : '')}>{entry.oldValue}</del>
                              </span>
                            </>
                          ) : entry.kind === 'create' ? (
                            <>
                              <span className="diff-field">{entry.label}</span>
                              <span className="diff-sep" aria-hidden="true">
                                {': '}
                              </span>
                              <span className="diff-values">
                                <ins className={'diff-new' + (entry.mono ? ' mono' : '')}>{entry.newValue}</ins>
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="diff-field">{entry.label}</span>
                              <span className="diff-sep" aria-hidden="true">
                                {': '}
                              </span>
                              <span className="diff-values">
                                <del className={'diff-old' + (entry.mono ? ' mono' : '')}>{entry.oldValue}</del>
                                <span className="diff-arrow" aria-hidden="true">
                                  {' → '}
                                </span>
                                <ins className={'diff-new' + (entry.mono ? ' mono' : '')}>{entry.newValue}</ins>
                              </span>
                              {entry.conflict && (
                                <Badge tone="danger" className="diff-conflict-badge">
                                  {en ? 'Conflict' : '冲突'}
                                </Badge>
                              )}
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                    <div className="controls">
                      <Button
                        disabled={busy}
                        aria-describedby={isRetirement(item) ? 'retirement-' + item.id : undefined}
                        onClick={() => void action('/api/changes/' + encodeURIComponent(item.id) + '/approve')}
                      >
                        {en ? 'Approve' : '批准'}
                      </Button>
                      <Button
                        variant="outline-danger"
                        disabled={busy}
                        onClick={() => void action('/api/changes/' + encodeURIComponent(item.id) + '/reject')}
                      >
                        {en ? 'Reject' : '驳回'}
                      </Button>
                    </div>
                  </section>
                );
              })
          )}
        </>
      )}
      {tab === 'unverified' && !query.isLoading && !query.isError && (
        <>
          {!unverified.data?.length ? (
            <div className="empty">{en ? 'No records yet' : '暂无记录'}</div>
          ) : (
            unverified.data
              .filter((item) =>
                (item.name + ' ' + item.id).toLocaleLowerCase().includes(filter.toLocaleLowerCase())
              )
              .map((item) => (
                <div className="row" key={item.id}>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={selected.includes(item.id)}
                      onChange={(event) => pick(item.id, event.target.checked)}
                    />
                    <span>
                      {item.name} · {typeLabel(item.type, en)}
                    </span>
                  </label>
                  <div className="controls">
                    <Button variant="ghost" onClick={() => onOpen(item.id, item.type)}>
                      {en ? 'View' : '查看'}
                    </Button>
                    <Button
                      disabled={busy}
                      onClick={() =>
                        void promptVerify(en ? 'Verify asset' : '核实资产', item.name, [item.id])
                      }
                    >
                      {en ? 'Verify' : '核实'}
                    </Button>
                    {item.type === 'host' && (
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void promptVerify(
                            en ? 'Verify with IPs and ports' : '连同 IP 和端口核实',
                            item.name,
                            [item.id],
                            true
                          )
                        }
                      >
                        {en ? 'Verify with IPs and ports' : '连同 IP 和端口核实'}
                      </Button>
                    )}
                  </div>
                </div>
              ))
          )}
        </>
      )}
      {tab === 'outdated' && !query.isLoading && !query.isError && (
        <>
          {!outdated.data?.length ? (
            <div className="empty">{en ? 'No outdated services' : '没有落后或待确认的服务'}</div>
          ) : (
            <div className="grid pending-outdated-grid">
              {outdated.data
                .filter((item) =>
                  (item.name + ' ' + item.id).toLocaleLowerCase().includes(filter.toLocaleLowerCase())
                )
                .map((item) => (
                  <article
                    className="card"
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpen(item.id, item.type)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') onOpen(item.id, item.type);
                    }}
                  >
                    <div className="card-title">{item.name}</div>
                    <div className="muted mono">
                      {item.fields?.current_version || '—'} → {item.fields?.latest_version || '—'}
                    </div>
                  </article>
                ))}
            </div>
          )}
          {alerts.data && (
            <AlertSettings api={api} initial={alerts.data} onSaved={refresh} en={en} />
          )}
        </>
      )}
    </>
  );
}

function AlertSettings({
  api,
  initial,
  onSaved,
  en,
}: {
  api: API;
  initial: { enabled: boolean; webhook_url?: string; format?: string };
  onSaved: () => void;
  en: boolean;
}) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [url, setURL] = useState(initial.webhook_url || '');
  const [format, setFormat] = useState(initial.format || 'feishu');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api('/api/versions/alerts', {
        method: 'PUT',
        body: JSON.stringify({ enabled, webhook_url: url, format }),
      });
      showToast({
        message: en ? 'Alert settings saved' : '提醒设置已保存',
        tone: 'success',
      });
      onSaved();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="section">
      <h2>{en ? 'Webhook alerts' : 'Webhook 提醒'}</h2>
      <form className="webhook-alert-form" onSubmit={handleSubmit}>
        <label className="check-row">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          <span>{en ? 'Enable webhook' : '启用 Webhook'}</span>
        </label>
        <div className="webhook-form-grid">
          <label className="form-field">
            <span>{en ? 'Bot webhook URL' : '机器人 Webhook URL'}</span>
            <input
              type="url"
              value={url}
              onChange={(event) => setURL(event.target.value)}
              placeholder="https://..."
            />
          </label>
          <label className="form-field">
            <span>{en ? 'Bot type' : '机器人类型'}</span>
            <select value={format} onChange={(event) => setFormat(event.target.value)}>
              <option value="feishu">{en ? 'Feishu' : '飞书'}</option>
              <option value="wecom">{en ? 'WeCom' : '企业微信'}</option>
            </select>
          </label>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <Button type="submit" loading={saving}>
            {en ? 'Save alert settings' : '保存提醒设置'}
          </Button>
        </div>
      </form>
    </section>
  );
}
