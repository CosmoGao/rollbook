import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from './components/ui/button';
import { openConfirm } from './components/ui/dialog-service';
import { showToast } from './components/ui/toast';
import { formatDateTime } from './lib/format';
import { queryClient } from './lib/query-client';
import { partLabel } from './part-fields';
import { confirmPartDiscard } from './part-dialog';
import type { Part } from './Parts';

type API = <T>(path: string, options?: RequestInit) => Promise<T>;
type Host = {
  id: string;
  name: string;
  rev: number;
  status?: string;
  fields?: Record<string, unknown>;
  retired_at?: string;
  retirement_reason?: string;
};
type Props = { api: API; en: boolean };
type Mode = 'unit' | 'batch' | 'board' | 'retire';
type Point = { state: string; storage?: string; host_id?: string; slot?: string };
export type Movement = {
  rev: number;
  moved_at: string;
  reason: string;
  from: Point;
  from_name?: string;
  to: Point;
  to_name?: string;
};
type Choice = { action: string; target?: string; slot?: string; storage?: string };

function physical(h: Host) {
  return !['虚拟机', 'LXC', '容器', '显示器'].includes(String(h.fields?.kind));
}
function label(p: Part, en: boolean) {
  return [partLabel(p.part.category, en), p.part.brand, p.part.model, p.id].filter(Boolean).join(' · ');
}
function position(d: Point, name: string | undefined, en: boolean) {
  return [name || partLabel(d.state, en), d.host_id, d.slot, d.storage].filter(Boolean).join(' · ');
}
export function MovementHistory({ item, en }: { item: Part; en: boolean }) {
  return (
    <section>
      <h3>{en ? 'Movement history' : '装拆与流转历史'}</h3>
      {!item.history?.length && <p className="muted">{en ? 'No movements yet.' : '暂无流转记录。'}</p>}
      {item.history?.map((m) => (
        <div className="move-history" key={m.rev}>
          <time className="muted mono" dateTime={m.moved_at} title={m.moved_at}>
            {formatDateTime(m.moved_at, en)}
          </time>
          <div>
            {position(m.from, m.from_name, en)} → {position(m.to, m.to_name, en)}
          </div>
          <div>{m.reason}</div>
        </div>
      ))}
    </section>
  );
}

export function HostParts({
  api,
  en,
  host,
  items,
  open,
  refresh,
}: Props & { host: Host; items: Part[]; open: (id: string, type: string) => void; refresh: () => void }) {
  const [mode, setMode] = useState<Mode>();
  if (!physical(host)) return null;
  const active = host.status === '在用';
  return (
    <section className="section host-parts">
      <div className="section-header">
        <h2>
          {en ? 'Installed parts' : '已装配件'} · {items.length}
        </h2>
      </div>
      {host.retired_at ? (
        <p>
          {en ? 'Retired' : '设备已退役'} · {formatDateTime(host.retired_at, en)} · {host.retirement_reason}
        </p>
      ) : (
        <>
          {!items.length && <p className="muted">{en ? 'No parts installed.' : '尚未安装配件。'}</p>}
          {items.map((p) => (
            <div className="host-part" key={p.id}>
              <strong>{p.slot || (en ? 'No slot' : '未填槽位')}</strong>
              <Button type="button" variant="link" onClick={() => open(p.id, 'part')}>
                {label(p, en)}
              </Button>
            </div>
          ))}
          <div className="parts-line">
            {(active || items.length > 0) && (
              <Button variant="outline" type="button" onClick={() => setMode('batch')}>
                {en ? 'Manage parts' : '装拆配件'}
              </Button>
            )}
            {active && items.some((p) => p.part.category === 'motherboard') && (
              <Button variant="outline" type="button" onClick={() => setMode('board')}>
                {en ? 'Replace board' : '更换主板'}
              </Button>
            )}
            <Button type="button" variant="outline-danger" onClick={() => setMode('retire')}>
              {en ? 'Retire device' : '整机退役'}
            </Button>
          </div>
          <p className="muted">
            {en
              ? 'Temporary shutdown keeps all parts installed. Retirement requires a destination for each part.'
              : '临时停用保留装机关系。整机退役需逐件核对去向。'}
          </p>
        </>
      )}
      {mode && (
        <MoveDialog {...{ api, en, host, mode, items }} close={() => setMode(undefined)} saved={refresh} />
      )}
    </section>
  );
}

type DialogProps = Props & { mode: Mode; host?: Host; items: Part[]; close: () => void; saved: () => void };
export function MoveDialog({ api, en, host, mode, items, close, saved }: DialogProps) {
  const retire = mode === 'retire';
  const board = mode === 'board';
  const optional = mode === 'batch';
  const canAdd = host?.status === '在用' && !retire;
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [stock, setStock] = useState<Part[]>([]);
  const [hosts, setHosts] = useState<Host[]>([]);
  const [extra, setExtra] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const slotConflict = error.startsWith('slot:');
  const slotAttrs = {
    'aria-invalid': slotConflict || undefined,
    'aria-describedby': slotConflict ? 'slot-error' : undefined,
  };
  const errorRef = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const confirming = useRef(false);
  const t = (zh: string, english: string) => (en ? english : zh);
  const title = retire
    ? t('整机退役', 'Retire device')
    : board
      ? t('更换主板', 'Replace board')
      : t('装拆与流转', 'Move parts');
  useEffect(() => {
    let live = true;
    setLoading(true);
    setFailed(false);
    Promise.all([
      api<Host[]>('/api/browse?type=host'),
      canAdd ? api<{ items: Part[] }>('/api/parts?state=idle') : Promise.resolve({ items: [] }),
    ])
      .then(([all, spares]) => {
        if (!live) return;
        setHosts(all.filter((h) => physical(h) && h.status === '在用' && h.id !== host?.id));
        setStock(spares.items.filter((p) =>
          (!p.reserved_host || p.reserved_host === host?.id) &&
          (!board || p.part.category === 'motherboard')
        ));
      })
      .catch(() => {
        if (live) setFailed(true);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [api, canAdd, host?.id, board, retry]);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const dismiss = async () => {
    if (busy || confirming.current) return;
    if (dirty) {
      confirming.current = true;
      const ok = await confirmPartDiscard(en);
      confirming.current = false;
      if (!ok) return;
    }
    close();
  };
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || failed || loading || confirming.current) return;
    const data = new FormData(e.currentTarget);
    const reason = String(data.get('reason') || '').trim();
    const host_revs: Record<string, number> = {};
    const moves: ({ id: string; rev: number } & Point)[] = [];
    if (retire && host) host_revs[host.id] = host.rev;
    for (const p of items) {
      const c = choices[p.id];
      if (!c?.action) continue;
      if (p.host_id) host_revs[p.host_id] = host?.rev ?? p.host_rev!;
      const base = { id: p.id, rev: p.rev };
      if (c.action === 'keep' || c.action === 'move') {
        const target = c.action === 'keep' ? p.host_id : c.target;
        const next = hosts.find((h) => h.id === target);
        if (next && !host_revs[next.id]) host_revs[next.id] = next.rev;
        moves.push({ ...base, state: 'installed', host_id: target, slot: c.slot?.trim() });
      } else moves.push({ ...base, state: c.action, storage: c.storage?.trim() });
    }
    const added = stock.find((p) => p.id === extra);
    if (host && added) {
      host_revs[host.id] = host.rev;
      moves.push({
        id: added.id,
        rev: added.rev,
        state: 'installed',
        host_id: host.id,
        slot: String(data.get('new-slot') || '').trim(),
      });
    }
    if (!moves.length && !retire)
      return setError(t('请选择要装入的配件或变更去向。', 'Select a spare or change a destination.'));
    if (!reason) return setError(t('请填写操作原因。', 'Give a reason for this change.'));
    const retiring = moves.filter((m) => m.state === 'retired');
    if (retire || retiring.length) {
      confirming.current = true;
      const ok = await openConfirm({
        title: t('确认永久退役？', 'Confirm permanent retirement?'),
        target: [retire ? host?.name : '', ...retiring.map((m) => m.id)].filter(Boolean).join(' · '),
        consequence: retire
          ? t('退役后无法恢复。将取消本机季度计划并释放预留，配件按所选去向处理。',
              'Retirement is permanent. Cancels device plans and releases reservations. Parts follow their destinations.')
          : t('退役后无法恢复。退役件将释放预留。', 'Retirement is permanent and releases reservations.'),
        confirmLabel: t('确认退役', 'Retire'),
        cancelLabel: t('取消', 'Cancel'),
        destructive: true,
      });
      confirming.current = false;
      if (!ok) return;
    }
    setBusy(true);
    setError('');
    try {
      await api('/api/parts/moves', {
        method: 'POST',
        body: JSON.stringify({
          reason,
          change: { moves, host_revs, retire_host: retire ? host?.id : undefined },
        }),
      });
      for (const key of ['parts', 'assets', 'asset-search', 'host-tree'])
        void queryClient.invalidateQueries({ queryKey: [key] });
      showToast({ tone: 'success', message: t('已更新配件去向', 'Part destinations updated') });
      close();
      saved();
    } catch (err) {
      setError(
        (err instanceof Error ? err.message : String(err)) +
          ' ' +
          t(
            '请核对槽位和去向。如版本已变更，请重新打开详情。',
            'Check slots and destinations. Reopen details if the revision changed.'
          )
      );
      setBusy(false);
    }
  };
  const required = t('（必填）', ' (required)');
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) void dismiss();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop" />
        <Dialog.Content
          className="modal radix-modal part-dialog move-dialog"
          onOpenAutoFocus={() => {
            trigger.current = document.activeElement as HTMLElement;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            trigger.current?.focus();
          }}
        >
          <Dialog.Close className="modal-close" disabled={busy} aria-label={t('关闭', 'Close')}>
            ×
          </Dialog.Close>
          <Dialog.Title>
            {title}
            {host ? ' · ' + host.name : ''}
          </Dialog.Title>
          <Dialog.Description className="muted">
            {retire
              ? t(
                  '设备将永久停用。IP 和服务不变，如需释放请先走停用预览。逐件确认去向，配件不会自动退役。',
                  'Permanently deactivate this device. IPs and services stay unchanged. Use the offline preview first to release them. Choose each destination.'
                )
              : board
                ? t(
                    '逐件核对旧板去向和沿用件槽位。设备编号、IP 和服务保持不变。',
                    'Check each destination and slot. Device ID, IPs and services are preserved.'
                  )
                : t(
                    '同一设备的已填槽位不可重复。未知槽位可留空。',
                    'Each named slot must be unique on its device. Leave unknown slots blank.'
                  )}
          </Dialog.Description>
          {loading ? (
            <p role="status" aria-busy="true">
              {t('正在加载设备和配件…', 'Loading devices and parts…')}
            </p>
          ) : failed ? (
            <div role="alert">
              {t('无法读取设备或配件。', 'Unable to load devices or parts.')}{' '}
              <Button variant="outline" type="button" onClick={() => setRetry(retry + 1)}>
                {t('重试', 'Retry')}
              </Button>
            </div>
          ) : (
            <form
              className="asset-form"
              onChange={() => {
                setDirty(true);
                setError('');
              }}
              onSubmit={submit}
            >
              <div className="asset-form-fields">
                {error && (
                  <div className="error" id="slot-error" ref={errorRef} tabIndex={-1} role="alert">
                    {slotConflict ? error.replace(/^slot: /, t('槽位 · ', 'Slot · ')).split(';')[0] : error}
                  </div>
                )}
                {canAdd && (
                  <fieldset className="form-section">
                    <legend>
                      {board ? t('新主板', 'New board') : t('从库存装入', 'Install from stock')}
                    </legend>
                    <label>
                      {t('闲置配件', 'Idle part')}
                      {board && required}
                      <select
                        name="spare"
                        required={board}
                        value={extra}
                        onChange={(e) => setExtra(e.target.value)}
                      >
                        <option value="">{t('选择配件', 'Select a part')}</option>
                        {stock.map((p) => (
                          <option key={p.id} value={p.id}>
                            {label(p, en)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!stock.length && (
                      <p className="muted">
                        {t(
                          '暂无可用库存，请先到硬件配件建档。',
                          'No matching stock. Register a spare in Hardware parts first.'
                        )}
                      </p>
                    )}
                    {extra && (
                      <label>
                        {t('新件槽位', 'New slot')}
                        <input name="new-slot" {...slotAttrs} />
                      </label>
                    )}
                  </fieldset>
                )}
                {items.map((p) => {
                  const c = choices[p.id] || { action: '' };
                  const set = (next: Choice) => setChoices({ ...choices, [p.id]: next });
                  const keep =
                    p.host_id &&
                    (host || hosts.some((h) => h.id === p.host_id)) &&
                    !retire &&
                    !(board && p.part.category === 'motherboard') &&
                    (!host || host.status === '在用');
                  const targets = hosts.filter((h) => h.id !== p.host_id && (!p.reserved_host || p.reserved_host === h.id));
                  return (
                    <fieldset className="form-section" key={p.id}>
                      <legend>
                        {[partLabel(p.part.category, en), p.part.brand, p.part.model]
                          .filter(Boolean)
                          .join(' · ')}
                      </legend>
                      <div className="muted">
                        <span className="mono">{p.id}</span> ·{' '}
                        {[p.host_name || partLabel(p.part.state, en), p.slot, p.part.storage]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                      {p.reserved_host && (
                        <p>{t('已预留给', 'Reserved for')} {p.reserved_host} · {t('送修或退役将释放预留。', 'Repair or retirement releases the reservation.')}</p>
                      )}
                      <label>
                        {t('去向', 'Destination')}
                        {!optional && required}
                        <select
                          name="action"
                          required={!optional}
                          value={c.action}
                          onChange={(e) => set({ action: e.target.value })}
                        >
                          <option value="">
                            {optional ? t('不变', 'No change') : t('请选择', 'Choose')}
                          </option>
                          {keep && (
                            <option value="keep">{t('原机沿用，重核槽位', 'Keep and recheck slot')}</option>
                          )}
                          {p.part.state !== 'repair' && targets.length > 0 && (
                            <option value="move">
                              {p.host_id ? t('移装', 'Transfer') : t('装入', 'Install')}
                            </option>
                          )}
                          {p.part.state !== 'idle' && (
                            <option value="idle">
                              {p.host_id ? t('拆下入库', 'Remove to stock') : t('返库', 'Return to stock')}
                            </option>
                          )}
                          {p.part.state !== 'repair' && (
                            <option value="repair">{t('送修', 'Send for repair')}</option>
                          )}
                          <option value="retired">{t('退役', 'Retire')}</option>
                        </select>
                      </label>
                      {c.action === 'move' && (
                        <label>
                          {t('目标设备', 'Target device')}
                          {required}
                          <select
                            name="target"
                            required
                            value={c.target || ''}
                            onChange={(e) => set({ ...c, target: e.target.value })}
                          >
                            <option value="">{t('请选择', 'Choose')}</option>
                            {targets.map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.name} · {h.id}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {c.action === 'keep' || c.action === 'move' ? (
                        <label>
                          {t('核对后槽位', 'Confirmed slot')}
                          <input
                            name="slot"
                            {...slotAttrs}
                            value={c.slot || ''}
                            onChange={(e) => set({ ...c, slot: e.target.value })}
                          />
                        </label>
                      ) : (
                        c.action && (
                          <label>
                            {c.action === 'idle'
                              ? t('存放位置', 'Storage location')
                              : t('去向说明', 'Destination details')}
                            <input
                              name="storage"
                              value={c.storage || ''}
                              onChange={(e) => set({ ...c, storage: e.target.value })}
                            />
                          </label>
                        )
                      )}
                    </fieldset>
                  );
                })}
                <label>
                  {t('操作原因', 'Reason')}
                  {required}
                  <input name="reason" required />
                </label>
              </div>
              <div className="modal-actions">
                <Button type="button" variant="outline" disabled={busy} onClick={dismiss}>
                  {t('取消', 'Cancel')}
                </Button>
                <Button type="submit" loading={busy} variant={retire ? 'destructive' : 'default'}>
                  {busy
                    ? t('保存中…', 'Saving…')
                    : retire
                      ? t('核对并退役', 'Review retirement')
                      : t('保存去向', 'Save destinations')}
                </Button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
