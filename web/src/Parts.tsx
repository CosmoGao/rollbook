import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button } from './components/ui/button';
import { Badge } from './components/ui/badge';
import { CopyButton } from './components/ui/copy-button';
import { CatalogTable, SkeletonRows } from './components/ui/catalog';
import { openConfirm } from './components/ui/dialog-service';
import { showToast } from './components/ui/toast';
import { queryClient } from './lib/query-client';
import { categories, states, specs, partLabel, partValue } from './part-fields';

type API = <T>(path: string, options?: RequestInit) => Promise<T>;
type Data = {
  category: string;
  state: string;
  brand?: string;
  model?: string;
  serial?: string;
  storage?: string;
  specs?: Record<string, string>;
  warranty_months?: number;
  warranty_until?: string;
  replace_on?: string;
  replace_reason?: string;
};
type Purchase = { date?: string; amount?: string; currency?: string };
type Part = {
  id: string;
  rev: number;
  purchase_id: string;
  quantity: number;
  part: Data;
  purchase: Purchase;
  expires?: string;
};
type List = { items: Part[]; totals: Record<string, string>; unknown_purchases: number };
type Props = { api: API; en: boolean };
const purchaseKeys = ['date', 'amount', 'currency'] as const;
const initialID = () => new URLSearchParams(location.search).get('id') || '';
const empty = { q: '', category: '', state: '' };
const partURL = '/assets?tab=parts';

function State({ value, en }: { value: string; en: boolean }) {
  return (
    <Badge tone={value === 'repair' ? 'warning' : value === 'idle' ? 'success' : 'neutral'}>
      {partLabel(value, en)}
    </Badge>
  );
}

function summary(data: Data, en: boolean) {
  return Object.entries(data.specs || {})
    .map(([key, v]) => {
      if (key === 'capacity_gb') return v + ' GB';
      if (key === 'watts') return v + ' W';
      if (key === 'speed_mts') return v + ' MT/s';
      if (['cores', 'threads', 'ecc', 'redundant', 'm2', 'sata', 'memory_slots'].includes(key))
        return partLabel(key, en) + ' ' + partValue(key, v, en);
      return v;
    })
    .join(' · ');
}

export function PartsHeading({ api, en }: Props) {
  const [create, setCreate] = useState(false);
  return (
    <div className="hero page-heading">
      <div>
        <h1>{en ? 'Hardware parts' : '硬件配件'}</h1>
        <p className="muted">
          {en ? 'Track individual units. Kits share one purchase.' : '每件配件独立编号，套装共用一笔采购。'}
        </p>
      </div>
      <Button type="button" onClick={() => setCreate(true)}>
        {en ? 'New part' : '新建配件'}
      </Button>
      {create && <PartDialog api={api} en={en} id="" close={() => setCreate(false)} />}
    </div>
  );
}

export function Parts({ api, en }: Props) {
  const [filter, setFilter] = useState(empty);
  const [query, setQuery] = useState(empty);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [selected, setSelected] = useState(initialID);
  const list = useQuery({
    queryKey: ['parts', 'list', query],
    queryFn: () => api<List>('/api/parts?' + new URLSearchParams(query)),
    placeholderData: keepPreviousData,
  });
  const apply = (next: typeof filter) => {
    setFilter(next);
    setQuery(next);
    setPage(1);
  };
  const open = (id: string) => {
    setSelected(id);
    history.replaceState({}, '', partURL + '&id=' + encodeURIComponent(id));
  };
  const rows = list.data?.items || [];
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  const headers = en
    ? ['Part / ID', 'Condition', 'Specifications', 'Storage', 'Warranty ends']
    : ['配件 / 编号', '实物状态', '规格', '存放位置', '保修截止'];
  const totals = Object.entries(list.data?.totals || {})
    .map(([currency, v]) => currency + ' ' + v)
    .join(' · ');
  return (
    <>
      <form
        className="filter-toolbar parts-filter"
        onSubmit={(e) => {
          e.preventDefault();
          apply(filter);
        }}
      >
        <input
          type="search"
          aria-label={en ? 'Search parts' : '搜索配件'}
          placeholder={en ? 'ID, model, serial or spec' : '编号、型号、序列号或规格'}
          value={filter.q}
          onChange={(e) => setFilter({ ...filter, q: e.target.value })}
        />
        {(['category', 'state'] as const).map((k) => (
          <select
            key={k}
            aria-label={partLabel(k, en)}
            value={filter[k]}
            onChange={(e) => setFilter({ ...filter, [k]: e.target.value })}
          >
            <option value="">
              {en ? 'All ' + (k === 'category' ? 'categories' : 'conditions') : '全部' + partLabel(k, en)}
            </option>
            {(k === 'category' ? categories : states).map((v) => (
              <option key={v} value={v}>
                {partLabel(v, en)}
              </option>
            ))}
          </select>
        ))}
        <Button type="submit" variant="outline" loading={list.isFetching}>
          {en ? 'Apply' : '筛选'}
        </Button>
        <Button type="button" variant="ghost" onClick={() => apply(empty)}>
          {en ? 'Clear' : '清空筛选'}
        </Button>
      </form>
      {list.isError && (
        <div role="alert" className="error">
          {list.error.message}{' '}
          <Button type="button" variant="outline" onClick={() => list.refetch()}>
            {en ? 'Retry' : '重试'}
          </Button>
        </div>
      )}
      {list.isPending && <SkeletonRows />}
      {list.data && (
        <section className="parts-list" aria-busy={list.isFetching}>
          <p role="status" className="muted">
            {list.isFetching
              ? en
                ? 'Refreshing…'
                : '刷新中…'
              : en
                ? rows.length + ' units'
                : rows.length + ' 件'}{' '}
            · {en ? 'Matched purchases, counted once' : '匹配采购合计（整套只计一次）'} {totals || '—'}
            {!!list.data.unknown_purchases &&
              ' · ' +
                (en ? 'Unknown amounts ' : '金额未知 ') +
                list.data.unknown_purchases +
                (en ? '' : ' 笔')}
          </p>
          {rows.length ? (
            <CatalogTable headers={headers} responsiveCards ariaLabel={en ? 'Hardware parts' : '硬件配件'}>
              {rows.slice((current - 1) * size, current * size).map((item) => (
                <tr key={item.id} className="card">
                  <td className="asset-name-cell">
                    <Button type="button" variant="link" onClick={() => open(item.id)}>
                      {[item.part.brand, item.part.model].filter(Boolean).join(' ') ||
                        partLabel(item.part.category, en)}
                    </Button>
                    <div className="mono muted">{item.id}</div>
                  </td>
                  <td className="asset-status-cell">
                    <State value={item.part.state} en={en} />
                  </td>
                  <td className="asset-kind-cell" data-label={headers[2]}>
                    <span>
                      {[partLabel(item.part.category, en), summary(item.part, en)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </td>
                  <td className="asset-site-cell" data-label={headers[3]}>
                    {item.part.storage || '—'}
                  </td>
                  <td className="asset-ip-cell" data-label={headers[4]}>
                    {item.expires || (en ? 'Unknown' : '未知')}
                  </td>
                </tr>
              ))}
            </CatalogTable>
          ) : (
            <div className="empty">
              {Object.values(query).some(Boolean)
                ? en
                  ? 'No matches. Adjust or clear the filters.'
                  : '没有匹配的配件，请调整或清空筛选。'
                : en
                  ? 'Register your first spare or kit with New part.'
                  : '暂无配件。点击「新建配件」登记旧件或套装。'}
            </div>
          )}
          {rows.length > 0 && (
            <div className="parts-pages">
              <select
                aria-label={en ? 'Page size' : '每页条数'}
                value={size}
                onChange={(e) => {
                  setSize(Number(e.target.value));
                  setPage(1);
                }}
              >
                {[20, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                    {en ? ' / page' : ' 条 / 页'}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                disabled={current === 1}
                onClick={() => setPage(current - 1)}
              >
                {en ? 'Previous' : '上一页'}
              </Button>
              <span>
                {current} / {pages}
              </span>
              <Button
                type="button"
                variant="outline"
                disabled={current === pages}
                onClick={() => setPage(current + 1)}
              >
                {en ? 'Next' : '下一页'}
              </Button>
            </div>
          )}
        </section>
      )}
      {selected && <PartDialog api={api} en={en} id={selected} close={() => setSelected('')} />}
    </>
  );
}

function PartDialog({ api, en, id, close }: Props & { id: string; close: () => void }) {
  const [editing, setEditing] = useState(!id);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Part>();
  const detail = useQuery({
    queryKey: ['parts', 'one', id],
    queryFn: () => api<List>('/api/parts?id=' + encodeURIComponent(id)),
    enabled: !!id,
    refetchOnWindowFocus: !editing,
  });
  const item = saved || detail.data?.items[0];
  const [original, setOriginal] = useState<Part>();
  const title = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const confirming = useRef(false);
  useEffect(() => {
    if (editing) document.querySelector<HTMLElement>('.part-dialog [name=category]')?.focus();
    else title.current?.focus();
  }, [editing]);
  const dismiss = async () => {
    if (busy || confirming.current) return;
    if (dirty) {
      // 确认框会临时接管焦点，继续编辑时保留原控件和选区。
      const field = document.activeElement;
      const input = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null;
      const start = input?.selectionStart;
      const end = input?.selectionEnd;
      const direction = input?.selectionDirection;
      // 内层对话框接管键盘前，连续按 Esc 也只请求一次确认。
      confirming.current = true;
      const discard = await openConfirm({
        title: en ? 'Discard unsaved changes?' : '放弃未保存的修改？',
        confirmLabel: en ? 'Discard' : '放弃修改',
        cancelLabel: en ? 'Keep editing' : '继续编辑',
      });
      confirming.current = false;
      if (!discard) {
        if (!(field instanceof HTMLElement) || !field.isConnected) return;
        field.focus();
        if (start != null && end != null) {
          input?.setSelectionRange(start, end, direction ?? undefined);
        }
        return;
      }
    }
    if (editing && item) {
      setEditing(false);
      setDirty(false);
      return;
    }
    history.replaceState({}, '', partURL);
    close();
  };
  const success = (next: Part) => {
    setSaved(next);
    history.replaceState({}, '', partURL + '&id=' + encodeURIComponent(next.id));
    setEditing(false);
    setDirty(false);
    void queryClient.invalidateQueries({ queryKey: ['parts'] });
    void queryClient.invalidateQueries({ queryKey: ['asset-search'] });
    showToast({ tone: 'success', message: en ? 'Part saved' : '配件已保存' });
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
          className="modal radix-modal part-dialog"
          onOpenAutoFocus={(e) => {
            trigger.current = document.activeElement as HTMLElement;
            if (!editing) {
              e.preventDefault();
              title.current?.focus();
            }
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            trigger.current?.focus();
          }}
        >
          <Dialog.Close className="modal-close" disabled={busy} aria-label={en ? 'Close' : '关闭'}>
            ×
          </Dialog.Close>
          <Dialog.Title ref={title} tabIndex={-1}>
            {editing
              ? original
                ? en
                  ? 'Edit part'
                  : '编辑配件'
                : en
                  ? 'New part'
                  : '新建配件'
              : en
                ? 'Part details'
                : '配件详情'}
          </Dialog.Title>
          <Dialog.Description className="muted">
            {(editing ? original : item)?.id ||
              (en ? 'Each unit gets a unique ID.' : '每件实物自动分配独立编号。')}
          </Dialog.Description>
          {editing ? (
            <PartForm
              api={api}
              en={en}
              original={original}
              onDirty={() => setDirty(true)}
              busy={busy}
              setBusy={setBusy}
              cancel={dismiss}
              success={success}
            />
          ) : item ? (
            <PartDetails
              item={item}
              en={en}
              edit={() => {
                setOriginal(item);
                setEditing(true);
              }}
            />
          ) : detail.isPending ? (
            <SkeletonRows />
          ) : (
            <div role="alert" className="error">
              {detail.error?.message || (en ? 'Part not found' : '未找到配件')}{' '}
              <Button type="button" onClick={() => detail.refetch()}>
                {en ? 'Retry' : '重试'}
              </Button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PartDetails({ item, en, edit }: { item: Part; en: boolean; edit: () => void }) {
  const d = item.part;
  const buy = item.purchase;
  const group = (title: string, fields: Record<string, unknown>) => (
    <section>
      <h3>{title}</h3>
      <dl className="parts-grid">
        {Object.entries(fields).map(([key, value]) => (
          <div key={key}>
            <dt className="muted">{partLabel(key, en)}</dt>
            <dd>{partValue(key, value, en)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  return (
    <>
      <div className="parts-detail" tabIndex={0}>
        <div className="parts-line">
          <strong>{[d.brand, d.model].filter(Boolean).join(' ') || partLabel(d.category, en)}</strong>
          <State en={en} value={d.state} />
          <CopyButton en={en} value={item.id} label={en ? 'Copy ID' : '复制编号'} />
        </div>
        {group(en ? 'Unit' : '实物信息', {
          category: d.category,
          serial: d.serial,
          storage: d.storage,
          rev: item.rev,
        })}
        {group(
          en ? 'Specifications' : '规格',
          Object.fromEntries(specs[d.category].map((k) => [k, d.specs?.[k]]))
        )}
        {group(en ? 'Shared purchase' : '采购信息', {
          purchase_id: item.purchase_id,
          quantity: item.quantity,
          date: buy.date,
          amount: buy.amount ? buy.currency + ' ' + buy.amount : undefined,
        })}
        {group(en ? 'Warranty and replacement' : '保修与更换', {
          warranty_months: d.warranty_months,
          expires: item.expires
            ? item.expires +
              (d.warranty_until ? (en ? ' (explicit)' : '（明确）') : en ? ' (calculated)' : '（推算）')
            : en
              ? 'Unknown'
              : '未知',
          replace_on: d.replace_on,
          replace_reason: d.replace_reason,
        })}
      </div>
      <div className="modal-actions">
        <Dialog.Close asChild>
          <Button type="button" variant="outline">
            {en ? 'Back' : '返回列表'}
          </Button>
        </Dialog.Close>
        <Button type="button" onClick={edit}>
          {en ? 'Edit' : '编辑配件'}
        </Button>
      </div>
    </>
  );
}

type FormProps = Props & {
  original?: Part;
  onDirty: () => void;
  busy: boolean;
  setBusy: (v: boolean) => void;
  cancel: () => void;
  success: (item: Part) => void;
};

function PartForm({ api, en, original, onDirty, busy, setBusy, cancel, success }: FormProps) {
  const [category, setCategory] = useState(original?.part.category || 'hdd');
  const [quantity, setQuantity] = useState('1');
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState('');
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const initial: Record<string, unknown> = {
    ...original?.part,
    ...original?.part.specs,
    ...original?.purchase,
  };
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const value = (key: string) => String(form.get(key) || '').trim();
    const fields = (keys: string[]) =>
      Object.fromEntries(keys.filter((k) => value(k)).map((k) => [k, value(k)]));
    const purchase = fields([...purchaseKeys]);
    const purchaseChanged = !original || purchaseKeys.some((k) => (original.purchase[k] || '') !== value(k));
    const reject = (key: string, message: string) => {
      setInvalid(key);
      setError(message);
      errorRef.current?.focus();
    };
    if (!value('reason'))
      return reject('reason', en ? 'Give a reason for this change.' : '请填写本次操作原因。');
    if (purchase.amount && !/^(0|[1-9]\d{0,14})(\.\d{1,2})?$/.test(purchase.amount))
      return reject(
        'amount',
        en ? 'Use a non-negative amount with up to two decimals.' : '实付总额须为非负数，最多两位小数。'
      );
    if ((purchase.currency || purchase.amount) && !/^[A-Z]{3}$/.test(purchase.currency || ''))
      return reject(
        'currency',
        en ? 'Enter a three-letter currency code such as USD.' : '请填写三位大写币种代码，例如 CNY。'
      );
    const part = {
      category,
      state: value('state'),
      ...fields(['brand', 'model', 'serial', 'storage', 'warranty_until', 'replace_on', 'replace_reason']),
      warranty_months: Number(value('warranty_months')),
      specs: fields(specs[category]),
    };
    setError('');
    setBusy(true);
    try {
      const saved = await api<Part>('/api/parts', {
        method: 'POST',
        body: JSON.stringify({
          id: original?.id,
          rev: original?.rev || 0,
          reason: value('reason'),
          change: {
            part,
            quantity: original ? undefined : Number(quantity),
            purchase: purchaseChanged ? purchase : undefined,
          },
        }),
      });
      success(saved);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const key = message.split(':')[0];
      reject(key, message.replace(key + ':', partLabel(key, en) + ':'));
    } finally {
      setBusy(false);
    }
  };
  const input = (key: string) => {
    const required = ['category', 'state', 'reason', 'quantity'].includes(key);
    const attrs = {
      name: key,
      required,
      defaultValue: String(initial[key] ?? ''),
      'aria-invalid': invalid === key || undefined,
      'aria-describedby': invalid === key ? 'part-error' : undefined,
    };
    const options =
      key === 'category'
        ? categories
        : key === 'state'
          ? states
          : ['ecc', 'redundant'].includes(key)
            ? ['', 'yes', 'no']
            : undefined;
    const integer = [
      'warranty_months',
      'capacity_gb',
      'speed_mts',
      'watts',
      'memory_slots',
      'm2',
      'sata',
      'cores',
      'threads',
    ].includes(key);
    const date = ['date', 'replace_on', 'warranty_until'].includes(key);
    return (
      <label key={key}>
        {partLabel(key, en)}
        {required && <span className="required-tag">{en ? 'Required' : '必填'}</span>}
        {key === 'quantity' ? (
          <input
            {...attrs}
            type="number"
            min={1}
            max={99}
            defaultValue="1"
            onChange={(e) => setQuantity(e.target.value)}
          />
        ) : options ? (
          <select
            {...attrs}
            defaultValue={
              key === 'category'
                ? category
                : key === 'state'
                  ? original?.part.state || 'idle'
                  : attrs.defaultValue
            }
            onChange={key === 'category' ? (e) => setCategory(e.target.value) : undefined}
          >
            {options.map((v) => (
              <option key={v} value={v}>
                {v ? partLabel(v, en) : en ? 'Unknown' : '未知'}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...attrs}
            type={date ? 'date' : integer ? 'number' : 'text'}
            min={
              integer ? (['memory_slots', 'sata', 'm2', 'warranty_months'].includes(key) ? 0 : 1) : undefined
            }
            max={key === 'warranty_months' ? 1200 : undefined}
            inputMode={key === 'amount' ? 'decimal' : undefined}
            placeholder={
              key === 'currency'
                ? 'CNY / USD'
                : key === 'amount'
                  ? en
                    ? 'Leave blank if unknown'
                    : '未知请留空'
                  : undefined
            }
          />
        )}
      </label>
    );
  };
  const section = (title: string, keys: string[], hint?: string) => (
    <fieldset className="form-section">
      <legend>{title}</legend>
      {hint && <p className="muted">{hint}</p>}
      <div className="parts-grid">{keys.map(input)}</div>
    </fieldset>
  );
  return (
    <form
      className="asset-form"
      onSubmit={submit}
      onChange={() => {
        onDirty();
        setInvalid('');
        setError('');
      }}
    >
      <div className="asset-form-fields">
        {error && (
          <div role="alert" ref={errorRef} className="error" tabIndex={-1} id="part-error">
            {error}
          </div>
        )}
        {section(
          en ? 'Unit' : '实物信息',
          [
            'category',
            'state',
            'brand',
            'model',
            'storage',
            ...(!original ? ['quantity'] : []),
            ...(Number(quantity) > 1 ? [] : ['serial']),
          ],
          Number(quantity) > 1
            ? en
              ? 'Add serial numbers to individual units after saving.'
              : '套装建档后可逐件补录序列号。'
            : undefined
        )}
        {section(en ? 'Specifications' : '规格', specs[category])}
        {section(
          en ? 'Purchase' : '采购信息',
          [...purchaseKeys],
          (original?.quantity || Number(quantity)) > 1
            ? en
              ? 'Date and total apply to all units in this purchase.'
              : '采购日期和总额由整套配件共享，修改会同步到每一件。'
            : undefined
        )}
        {section(
          en ? 'Warranty and replacement' : '保修与更换',
          ['warranty_months', 'warranty_until', 'replace_on', 'replace_reason'],
          en
            ? 'Explicit expiry takes priority. Otherwise calculated from purchase date, or unknown.'
            : '明确截止日优先。未填写时按采购日期和保修期推算，缺少依据则显示未知。'
        )}
        {input('reason')}
      </div>
      <div className="modal-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={cancel}>
          {en ? 'Cancel' : '取消'}
        </Button>
        <Button type="submit" loading={busy}>
          {busy
            ? en
              ? 'Saving…'
              : '保存中…'
            : original
              ? en
                ? 'Save'
                : '保存修改'
              : en
                ? 'Register'
                : '确认建档'}
        </Button>
      </div>
    </form>
  );
}
