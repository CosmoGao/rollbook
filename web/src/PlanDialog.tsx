import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { Button } from './components/ui/button';
import { SkeletonRows } from './components/ui/catalog';
import { showToast } from './components/ui/toast';
import { queryClient } from './lib/query-client';
import { confirmPartDiscard } from './part-dialog';
import { categories, partLabel } from './part-fields';
import { summary } from './Parts';
import type { Props, Edit, List, Translate } from './plan-types';

export function PlanDialog({
  api,
  en,
  edit,
  close,
  saved,
}: Props & { edit: Edit; close: () => void; saved: (date?: string) => void }) {
  const { action, plan, unit, review, list } = edit;
  const t: Translate = (zh, english) => (en ? english : zh);
  const [hostID, setHostID] = useState(plan?.host_id || review?.host_id || review?.id || '');
  const [category, setCategory] = useState(plan?.category || review?.category || '');
  const [selected, setSelected] = useState('');
  const [term, setTerm] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState('');
  const errorRef = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);
  const confirming = useRef(false);
  const trigger = useRef<HTMLElement | null>(null);
  const host = list.hosts.find((h) => h.id === hostID);
  const monitor = host?.kind === '显示器';
  const installed = list.installed.filter(
    (p) =>
      p.host_id === hostID &&
      p.part.category === category &&
      !plan?.reservations.some((r) => r.part_id === p.id && r.state === 'fulfilled')
  );
  const stock = useQuery({
    queryKey: ['plans', 'spares', list.as_of, category, q],
    queryFn: () => api<List>('/api/plans?' + new URLSearchParams({ as_of: list.as_of, category, q })),
    enabled: action === 'reserve',
    refetchOnWindowFocus: false,
  });
  const candidates = stock.data?.spares || [];
  const dismiss = async () => {
    if (busy || confirming.current) return;
    if (dirty.current) {
      confirming.current = true;
      const discard = await confirmPartDiscard(en);
      confirming.current = false;
      if (!discard) return;
    }
    close();
  };
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || confirming.current || !host) return;
    const form = new FormData(e.currentTarget);
    const value = (key: string) => String(form.get(key) || '').trim();
    const reject = (key: string, msg: string) => {
      setInvalid(key);
      setError(msg);
      errorRef.current?.focus();
    };
    const reason = value('reason');
    if (!reason) return reject('reason', t('请填写原因。', 'Enter a reason.'));
    const price = value('unit_price');
    const currency = value('currency').toUpperCase();
    if (price && !/^(0|[1-9]\d{0,14})(\.\d{1,2})?$/.test(price))
      return reject(
        'unit_price',
        t('预计单价须为非负数，最多两位小数。', 'Use a non-negative price with up to two decimals.')
      );
    if ((price || currency) && !/^[A-Z]{3}$/.test(currency))
      return reject('currency', t('请填写三位大写币种代码。', 'Enter a three-letter currency.'));
    const part = candidates.find((p) => p.id === value('spare'));
    if (action === 'reserve' && !part) return reject('spare', t('请重新选择配件。', 'Select a spare again.'));
    const keep = Object.fromEntries(
      installed.filter((p) => form.getAll('keep').includes(p.id)).map((p) => [p.id, p.rev])
    );
    const change = {
      action,
      id: plan?.id,
      rev: plan?.rev || 0,
      host_id: host.id,
      host_rev: host.rev,
      ...(action === 'save'
        ? {
            plan: {
              category,
              planned_on: value('planned_on'),
              target_qty: Number(value('target_qty')),
              unit_price: price,
              currency,
            },
            keep,
          }
        : {}),
      part_id: part?.id || unit?.part_id,
      part_rev: part?.rev || unit?.part_rev,
    };
    setBusy(true);
    try {
      await api('/api/plans', { method: 'POST', body: JSON.stringify({ change, reason }) });
      saved(value('planned_on'));
      for (const key of ['plans', 'parts']) void queryClient.invalidateQueries({ queryKey: [key] });
      showToast({ tone: 'success', message: t('季度清单已更新', 'Quarterly plans updated') });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const field = message.split(':')[0];
      reject(
        field === 'amount' ? 'unit_price' : field,
        message + ' ' + t('如数据已变化，请关闭并刷新清单。', 'If data changed, close and refresh the list.')
      );
    } finally {
      setBusy(false);
    }
  };
  const title =
    action === 'save'
      ? plan
        ? t('编辑计划', 'Edit plan')
        : t('新建计划', 'New plan')
      : partLabel(action, en);
  const required = <span className="required-tag">{t('必填', 'Required')}</span>;
  const attrs = (name: string) => ({
    name,
    'aria-invalid': invalid === name || undefined,
    'aria-describedby': invalid === name ? 'plan-error' : undefined,
  });
  const track = () => {
    dirty.current = true;
    setInvalid('');
    setError('');
  };
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) void dismiss();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop" />
        <Dialog.Content
          className="modal radix-modal part-dialog plan-dialog"
          onOpenAutoFocus={() => {
            trigger.current = document.activeElement as HTMLElement;
          }}
          onCloseAutoFocus={(e) => {
            if (trigger.current?.isConnected) {
              e.preventDefault();
              trigger.current.focus();
            } else document.querySelector<HTMLElement>('.planning h1')?.focus();
          }}
        >
          <Dialog.Close className="modal-close" disabled={busy} aria-label={t('关闭', 'Close')}>
            ×
          </Dialog.Close>
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description className="muted">
            {plan
              ? host?.name + ' · ' + partLabel(category, en) + ' · ' + plan.planned_on
              : t('同一设备同类需求每季度合并为一项。', 'One plan per device, category and quarter.')}
          </Dialog.Description>
          <form className="asset-form" onSubmit={submit} onChange={track}>
            <div className="asset-form-fields">
              {error && (
                <div id="plan-error" ref={errorRef} tabIndex={-1} role="alert" className="error">
                  {error}
                </div>
              )}
              {action === 'save' && (
                <>
                  {!plan && (
                    <>
                      <label>
                        {t('目标设备', 'Device')}
                        {required}
                        <select
                          {...attrs('host_id')}
                          required
                          value={hostID}
                          onChange={(e) => {
                            setHostID(e.target.value);
                            setCategory(
                              list.hosts.find((h) => h.id === e.target.value)?.kind === '显示器'
                                ? 'monitor'
                                : ''
                            );
                          }}
                        >
                          <option value="">{t('选择设备', 'Choose a device')}</option>
                          {list.hosts
                            .filter((h) => !h.retired)
                            .map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.name} · {h.id}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        {t('更新类别', 'Category')}
                        {required}
                        <select
                          name="category"
                          required
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                        >
                          <option value="">{t('选择类别', 'Choose a category')}</option>
                          {(monitor ? ['monitor'] : ['device', ...categories]).map((k) => (
                            <option key={k} value={k}>
                              {partLabel(k, en)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                  <div className="parts-grid">
                    <label>
                      {t('计划日期', 'Planned date')}
                      {required}
                      <input
                        {...attrs('planned_on')}
                        required
                        type="date"
                        defaultValue={plan?.planned_on || review?.replace_on || list.as_of}
                      />
                    </label>
                    <label>
                      {t('目标数量', 'Target quantity')}
                      {required}
                      <input
                        {...attrs('target_qty')}
                        required
                        type="number"
                        min={0}
                        max={monitor || category === 'device' ? 1 : 9999}
                        defaultValue={plan?.target_qty ?? 1}
                      />
                    </label>
                  </div>
                  <p className="muted">
                    {t(
                      '只淘汰不采购请填 0。规划不会改变实际装机状态。',
                      'Use 0 for retirement without replacement. Plans never change actual installations.'
                    )}
                  </p>
                  {!!installed.length && (
                    <fieldset className="form-section">
                      <legend>{t('沿用原机配件（逐件确认）', 'Retain installed units')}</legend>
                      {installed.map((p) => (
                        <label className="check-row" key={p.id}>
                          <input
                            type="checkbox"
                            name="keep"
                            value={p.id}
                            defaultChecked={plan?.reservations.some(
                              (r) => r.part_id === p.id && r.state === 'kept'
                            )}
                          />
                          {[p.slot, p.part.model, summary(p.part, en), p.id].filter(Boolean).join(' · ')}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  <div className="parts-grid">
                    <label>
                      {t('预计新购单价', 'Estimated unit price')}
                      <input
                        {...attrs('unit_price')}
                        inputMode="decimal"
                        placeholder={t('留空待估', 'Blank if unknown')}
                        defaultValue={plan?.unit_price}
                      />
                    </label>
                    <label>
                      {t('币种', 'Currency')}
                      <input {...attrs('currency')} defaultValue={plan?.currency} placeholder="CNY / USD" />
                    </label>
                  </div>
                </>
              )}
              {action === 'reserve' && (
                <>
                  <div className="parts-line">
                    <label>
                      {t('筛选规格', 'Filter specs')}
                      <input
                        type="search"
                        value={term}
                        placeholder="32 GB / DDR5"
                        onChange={(e) => setTerm(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            setQ(term);
                          }
                        }}
                      />
                    </label>
                    <Button type="button" variant="outline" onClick={() => setQ(term)}>
                      {t('筛选', 'Apply')}
                    </Button>
                  </div>
                  {stock.isPending ? (
                    <SkeletonRows />
                  ) : stock.isError ? (
                    <div role="alert" className="error">
                      {stock.error.message}{' '}
                      <Button type="button" onClick={() => stock.refetch()}>
                        {t('重试', 'Retry')}
                      </Button>
                    </div>
                  ) : candidates.length ? (
                    <fieldset key={q} className="form-section">
                      <legend>
                        {t('闲置备件', 'Available spares')}
                        {required}
                      </legend>
                      {candidates.map((p) => (
                        <label key={p.id} className="check-row">
                          <input
                            type="radio"
                            required
                            name="spare"
                            value={p.id}
                            onChange={() => setSelected(p.id)}
                          />
                          {[p.part.brand, p.part.model, summary(p.part, en), p.part.storage, p.id]
                            .filter(Boolean)
                            .join(' · ')}
                        </label>
                      ))}
                    </fieldset>
                  ) : (
                    <p>
                      {t(
                        '没有匹配的闲置件，请调整规格或核对库存。',
                        'No matching spares. Adjust specs or check inventory.'
                      )}
                    </p>
                  )}
                  <label className="check-row" key={'confirm-' + q + selected}>
                    <input type="checkbox" required name="confirmed" disabled={!selected} />
                    {t(
                      '已人工核对所选配件与设备兼容，可预留。',
                      'I checked compatibility and confirm this reservation.'
                    )}
                    {required}
                  </label>
                </>
              )}
              {action === 'release' && (
                <p>
                  {unit?.part_id} ·{' '}
                  {t(
                    '释放后恢复可用库存并重新计算缺口。',
                    'Returns the unit to available stock and recalculates the shortage.'
                  )}
                </p>
              )}
              {action === 'cancel' && (
                <p>
                  {t(
                    '将释放本计划的所有预留，并从预算中移除本项。不会拆下已安装配件。',
                    'Releases all reservations and removes this plan from the budget. Installed units stay in place.'
                  )}
                </p>
              )}
              <label>
                {action === 'save'
                  ? t('更新或淘汰原因', 'Replacement or retirement reason')
                  : partLabel('reason', en)}
                {required}
                <input
                  {...attrs('reason')}
                  required
                  defaultValue={action === 'save' ? plan?.reason || review?.replace_reason : ''}
                />
              </label>
            </div>
            <div className="modal-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={dismiss}>
                {t('返回', 'Back')}
              </Button>
              <Button
                type="submit"
                variant={action === 'cancel' ? 'destructive' : 'default'}
                loading={busy}
                disabled={action === 'reserve' && (!candidates.length || stock.isError)}
              >
                {busy
                  ? t('保存中…', 'Saving…')
                  : action === 'save'
                    ? t('保存计划', 'Save plan')
                    : action === 'reserve'
                      ? t('确认预留', 'Confirm reservation')
                      : action === 'release'
                        ? t('确认释放', 'Confirm release')
                        : t('确认取消计划', 'Confirm cancellation')}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
