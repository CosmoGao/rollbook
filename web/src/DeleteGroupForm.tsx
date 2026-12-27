import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { enumLabel, language, t } from './catalog-i18n';
import { Button } from './components/ui/button';
import { StatusBadge } from './components/ui/badge';
import { showToast } from './components/ui/toast';
import { formatDateTime } from './lib/format';
import { queryClient } from './lib/query-client';

type Item = {
  id: string;
  name: string;
  type: string;
  status: string;
  parent_id?: string;
  created_at: string;
};

type Plan = { items: Item[]; blockers: Item[]; snapshot?: string };
type Props = {
  asset: { id: string; rev: number; type: string };
  types: Record<string, string>;
  api: <T>(path: string, options?: RequestInit) => Promise<T>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  close: () => void;
  onDeleted: () => void;
};

const en = language === 'en';

function Scope({ plan, types }: { plan: Plan; types: Props['types'] }) {
  // The server returns parents before children. Group notes under their asset
  // even when their immediate parent is another note.
  const owners = new Map<string, string>();
  const notes = new Map<string, Item[]>();
  const assets: Item[] = [];
  for (const item of plan.items) {
    if (item.type !== 'note') {
      assets.push(item);
      continue;
    }
    const parent = item.parent_id!;
    const owner = owners.get(parent) ?? parent;
    owners.set(item.id, owner);
    const group = notes.get(owner) ?? [];
    group.push(item);
    notes.set(owner, group);
  }

  return (
    <>
      {plan.blockers.length > 0 && (
        <div className="delete-step-summary" role="alert">
          <strong>{en ? 'Deletion blocked' : '暂时无法删除'}</strong>
          <p>
            {en
              ? 'Resolve these references or pending changes first.'
              : '请先处理以下外部引用或待确认的提议。'}
          </p>
          <ul>
            {plan.blockers.map((item) => (
              <li key={item.id}>
                {item.type === 'context' ? (en ? 'Context' : '上下文') : t(types[item.type])}
                {' · '}
                {item.name} <span className="mono">{item.id}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <h3>
        {en
          ? `Deletion scope · ${plan.items.length} total, including ${owners.size} ${owners.size === 1 ? 'note' : 'notes'}`
          : `删除范围 · 共 ${plan.items.length} 条，含 ${owners.size} 条笔记`}
      </h3>
      {!plan.blockers.length && (
        <p className="delete-step-summary">
          {en ? 'Deletion is permanent and cannot be undone.' : '清单内的记录和笔记将永久删除，无法撤销。'}
        </p>
      )}
      <ul className="delete-items">
        {assets.map((item) => {
          const attached = notes.get(item.id);
          return (
            <li key={item.id}>
              <div className="delete-item-title">
                <strong>
                  {t(types[item.type])} · {item.name}
                </strong>
                <StatusBadge status={item.status} label={enumLabel('status', item.status)} />
              </div>
              <span className="mono muted">{item.id}</span>
              {attached && (
                <details>
                  <summary>
                    {en ? `Note details (${attached.length})` : `笔记明细（${attached.length} 条）`}
                  </summary>
                  <ul>
                    {attached.map((note) => (
                      <li key={note.id}>
                        {t(note.name)} · {formatDateTime(note.created_at, en)}
                        <div className="mono muted">{note.id}</div>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function DeleteGroupForm({ asset, types, api, busy, setBusy, close, onDeleted }: Props) {
  const [reason, setReason] = useState('');
  const [plan, setPlan] = useState<Plan>();
  const [error, setError] = useState('');
  const cancel = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const target = { id: asset.id, rev: asset.rev };
  const count = plan?.items.length ?? 0;

  useEffect(() => {
    if (error) alert.current?.focus();
    else if (plan) cancel.current?.focus();
    else input.current?.focus();
  }, [plan, error]);

  async function submit() {
    if (busy || !reason.trim() || (plan && (!plan.snapshot || plan.blockers.length))) return;
    setBusy(true);
    setError('');
    try {
      if (!plan) {
        const scope = await api<Plan>('/api/changes/delete-preview', {
          method: 'POST',
          body: JSON.stringify(target),
        });
        if (scope.items[0]?.id !== asset.id || (!scope.blockers.length && !scope.snapshot)) {
          throw new Error(en ? 'Incomplete preview. Try again.' : '删除清单不完整，请重新预览。');
        }
        setPlan(scope);
        return;
      }
      const { deleted } = await api<{ deleted: number }>('/api/changes/delete-confirm', {
        method: 'POST',
        body: JSON.stringify({ ...target, snapshot: plan.snapshot, reason: reason.trim() }),
      });
      queryClient.removeQueries({ queryKey: ['assets'] });
      showToast({
        message: en
          ? `Deleted ${deleted} ${deleted === 1 ? 'record' : 'records'}`
          : `已删除 ${deleted} 条记录`,
        tone: 'success',
      });
      onDeleted();
    } catch (e) {
      const status = (e as { status?: number }).status;
      setPlan(undefined);
      if (status === 409) {
        setError(
          plan
            ? en
              ? 'The records changed. Nothing was deleted. Preview again.'
              : '关联记录已变化，本次未删除。请重新预览。'
            : en
              ? 'This asset changed. Refresh its details first.'
              : '当前资产已变化，请刷新详情后再试。'
        );
      } else if (status === 403) {
        setError(en ? 'Access denied. Check your web session.' : '无权执行此操作，请检查网页登录状态。');
      } else {
        setError(
          (e instanceof Error ? e.message : String(e)) +
            (en ? ' Check the records and preview again.' : ' 请核对记录后重新预览。')
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="delete-group"
      onSubmit={(event) => {
        event.preventDefault();
        if (!plan) void submit();
      }}
    >
      <div className="delete-content" key={plan ? 'review' : 'reason'}>
        {!plan ? (
          <>
            <Dialog.Description className="muted">
              {asset.type === 'service'
                ? en
                  ? 'Review this service, its ports, endpoints, versions and notes before deleting them together.'
                  : '下一步将列出服务、所属端口、访问入口、版本和相关笔记，确认后一次删除。'
                : en
                  ? 'Review this record and its notes before deleting them together.'
                  : '下一步将列出这条记录和相关笔记，确认后一次删除。'}
            </Dialog.Description>
            <label>
              {en ? 'Deletion reason (required)' : '删除原因（必填）'}
              <input
                ref={input}
                required
                pattern={/.*\S.*/.source}
                value={reason}
                disabled={busy}
                placeholder={t('删除原因')}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          </>
        ) : (
          <>
            <Dialog.Description className="muted">
              {t('删除原因')} · {reason}
            </Dialog.Description>
            <Scope plan={plan} types={types} />
          </>
        )}
        {error && (
          <div ref={alert} tabIndex={-1} className="error" role="alert">
            {error}
          </div>
        )}
      </div>
      <div
        className="modal-actions"
        onClickCapture={(event) => {
          // 切换步骤后，连击的后续点击不能激活新出现的按钮。键盘激活的 detail 为 0。
          if (event.detail > 1) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        {!plan ? (
          <Button key="preview" type="submit" loading={busy}>
            {en ? 'Preview deletion' : '预览删除范围'}
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            aria-label={t('返回修改原因')}
            disabled={busy}
            onClick={() => setPlan(undefined)}
          >
            {en ? 'Back' : '返回'}
          </Button>
        )}
        {plan && (
          <Button
            key="confirm"
            type="button"
            variant="destructive"
            loading={busy}
            disabled={!!plan.blockers.length || !plan.snapshot}
            onClick={() => void submit()}
          >
            {en ? `Permanently delete ${count}` : `永久删除 ${count} 条`}
          </Button>
        )}
        <Button ref={cancel} type="button" variant="outline" disabled={busy} onClick={close}>
          {t('取消')}
        </Button>
      </div>
    </form>
  );
}
