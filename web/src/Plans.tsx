import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button } from './components/ui/button';
import { Badge } from './components/ui/badge';
import { SkeletonRows, Tabs } from './components/ui/catalog';
import { formatDateTime } from './lib/format';
import { categories, partLabel } from './part-fields';
import { summary, type Part } from './Parts';
import { PlanDialog } from './PlanDialog';
import type { Props, Edit, List, Plan, Review, Translate } from './plan-types';

const url = '/assets?tab=plans';
function pageLink(day: string) {
  return url + '&as_of=' + encodeURIComponent(day);
}
function warranty(r: Review, en: boolean) {
  return (
    <span>
      {partLabel(r.warranty, en)} {r.expires}
    </span>
  );
}
function paid(p: Part['purchase'], t: Translate) {
  return p.amount
    ? t('历史实付', 'Paid') + ' ' + p.currency + ' ' + p.amount
    : t('实付未知', 'Paid amount unknown');
}

export function Plans({ api, onOpen }: Pick<Props, 'api'> & { onOpen: (id: string, type: string) => void }) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const t: Translate = (zh, english) => (en ? english : zh);
  const params = new URLSearchParams(location.search);
  const [day, setDay] = useState(params.get('as_of') || '');
  const [tab, setTab] = useState('budget');
  const [edit, setEdit] = useState<Edit>();
  const [filter, setFilter] = useState('expiring_soon');
  const [page, setPage] = useState(1);
  const [terms, setTerms] = useState({ q: '', category: '' });
  const [applied, setApplied] = useState(terms);
  const query = useQuery({
    queryKey: ['plans', day, applied],
    queryFn: () => api<List>('/api/plans?' + new URLSearchParams({ as_of: day, ...applied })),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: !edit,
  });
  const data = query.data;
  const title = t('季度更新清单', 'Quarterly hardware plans');
  const selectDay = (date: string) => {
    setDay(date);
    setPage(1);
    history.replaceState({}, '', pageLink(date));
  };
  const heading = (
    <div className="hero page-heading">
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        <p className="muted">
          {t(
            '按需安排更换或淘汰。过保只提醒复核，不增加预算。',
            'Plan replacements or retirement. Warranty reminders never add costs.'
          )}
        </p>
      </div>
      <div className="parts-line">
        <Button asChild variant="outline">
          <a href="/assets?tab=parts">{t('硬件配件', 'Hardware parts')}</a>
        </Button>
        <Button
          type="button"
          disabled={!data || !data.hosts.some((h) => !h.retired)}
          onClick={() => data && setEdit({ action: 'save', list: data })}
        >
          {t('新建计划', 'New plan')}
        </Button>
      </div>
    </div>
  );
  const errors = query.isError && (
    <div className="error" role="alert">
      {query.error.message} {t('数据可能已过期。', 'Data may be stale.')}{' '}
      <Button type="button" variant="outline" onClick={() => query.refetch()}>
        {t('重试', 'Retry')}
      </Button>
    </div>
  );
  if (!data)
    return (
      <>
        {heading}
        {errors}
        {query.isPending && <SkeletonRows />}
      </>
    );
  const hosts = new Map(data.hosts.map((h) => [h.id, h.name]));
  const reviews = new Map(data.reviews.map((r) => [r.id, r]));
  const plans = data.plans.filter((p) => !p.cancelled);
  const replacements = data.reviews.filter((r) => r.this_quarter);
  const expiring = data.reviews.filter((r) => r.warranty === 'expiring_soon');
  const totals = Object.keys(data.totals).length;
  const rows =
    tab === 'spares'
      ? data.spares
      : tab === 'replace'
        ? replacements
        : tab === 'budget'
          ? plans
          : data.reviews.filter((r) => !filter || r.warranty === filter);
  const pages = Math.max(1, Math.ceil(rows.length / 20));
  const current = Math.min(pages, page);
  const link = (id: string, name?: string) => (
    <Button type="button" variant="link" onClick={() => onOpen(id, id.startsWith('part:') ? 'part' : 'host')}>
      {name || id}
    </Button>
  );
  const showPlan = (p: Plan) => {
    const label = partLabel(p.category, en);
    return (
      <article className="plan-row" key={p.id}>
        <div>
          <h2>
            {link(p.host_id, hosts.get(p.host_id))} · {label}
          </h2>
          <div className="muted">
            {p.planned_on} · {p.target_qty ? t('更新', 'Replace') : t('淘汰', 'Retire')}
          </div>
          <div>{p.reason}</div>
        </div>
        <div>
          <strong>
            {t('缺口', 'Shortage')} {p.shortage}
          </strong>{' '}
          · {t('目标', 'Target')} {p.target_qty} · {t('沿用', 'Keep')} {p.keep_qty} · {t('复用', 'Reuse')}{' '}
          {p.reuse_qty}
          <div className="muted">
            {t('预计单价', 'Estimated unit price')}{' '}
            {p.unit_price ? p.currency + ' ' + p.unit_price : p.shortage ? t('待估', 'Unpriced') : '—'}
          </div>
          <details>
            <summary>
              {t('核算依据', 'Calculation details')} · {p.reservations.length}
            </summary>
            <div className="mono">
              {p.id} · rev {p.rev}
            </div>
            {p.reservations.map((u) => (
              <div className="plan-unit" key={u.id}>
                {partLabel(u.state, en)} · {link(u.part_id, reviews.get(u.part_id)?.name)}{' '}
                <div className="mono">{u.part_id}</div>
                <div>
                  {formatDateTime(u.updated_at, en)} · {u.reason}
                </div>
              </div>
            ))}
          </details>
        </div>
        <div>
          <strong>{p.budget ? [p.currency, p.budget].join(' ') : t('待估', 'Unpriced')}</strong>
          <div className="parts-line">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEdit({ action: 'save', plan: p, list: data })}
            >
              {t('编辑计划', 'Edit plan')}
            </Button>
            {p.shortage > 0 && categories.includes(p.category) && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setEdit({ action: 'reserve', plan: p, list: data })}
              >
                {t('预留备件', 'Reserve spare')}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={() => setEdit({ action: 'cancel', plan: p, list: data })}
            >
              {t('取消计划', 'Cancel plan')}
            </Button>
          </div>
        </div>
        {p.reservations
          .filter((u) => u.state === 'active' || u.state === 'fulfilled')
          .map((u) => (
            <div key={u.id} className="plan-held parts-line">
              <Badge tone="neutral">{partLabel(u.state, en)}</Badge>
              {link(u.part_id)} {reviews.get(u.part_id)?.name}
              {u.state === 'active' && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEdit({ action: 'release', plan: p, unit: u, list: data })}
                >
                  {t('取消预留', 'Release spare')}
                </Button>
              )}
            </div>
          ))}
      </article>
    );
  };
  const showReview = (r: Review) => {
    const host = r.host_id || (r.category === 'monitor' ? r.id : '');
    return (
      <article key={r.id} className="plan-row">
        <div>
          {link(r.id, r.name || partLabel(r.category, en))} · {partLabel(r.category, en)}{' '}
          <div className="mono muted">{r.id}</div>
          {r.host_id && link(r.host_id, hosts.get(r.host_id))}
        </div>
        <div>
          {warranty(r, en)}
          <div className="muted">{paid(r.purchase, t)}</div>
        </div>
        <div>
          {r.replace_on || '—'} {r.replace_reason}
          {tab === 'replace' &&
            host &&
            !plans.some((p) => p.host_id === host && p.category === r.category) && (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEdit({ action: 'save', list: data, review: r })}
                >
                  {t('安排更换', 'Plan replacement')}
                </Button>
              </div>
            )}
        </div>
      </article>
    );
  };
  const showSpare = (p: Part) => (
    <article key={p.id} className="plan-row">
      <div>
        {link(p.id, p.part.model || p.id)} · {partLabel(p.part.category, en)}
        <div className="mono muted">{p.id}</div>
      </div>
      <div>
        {summary(p.part, en) || '—'}
        <div>{p.part.storage}</div>
      </div>
      <div>
        {warranty(reviews.get(p.id)!, en)}
        <div className="muted">{paid(p.purchase, t)}</div>
      </div>
    </article>
  );
  return (
    <div className="planning">
      {heading}
      {errors}
      <div className="parts-line">
        <label>
          {t('基准日', 'As of')}{' '}
          <input type="date" value={day || data.as_of} onChange={(e) => selectDay(e.target.value)} />
        </label>
        <span>
          {t('本季度', 'Quarter')} {data.quarter_start} — {data.quarter_end}
        </span>
        <Button type="button" variant="ghost" loading={query.isFetching} onClick={() => query.refetch()}>
          {t('刷新', 'Refresh')}
        </Button>
      </div>
      <div className="plan-total parts-line" role="status">
        <strong className="parts-line">
          {t('预计采购', 'Estimated purchases')}
          {totals
            ? Object.entries(data.totals).map(([code, value]) => (
                <span key={code}>
                  {code} {value}
                </span>
              ))
            : '—'}
        </strong>
        <span>
          {t('待估', 'Unpriced')} {data.unpriced} {t('项', 'items')}
        </span>
        <span className="muted">
          {t(
            '缺口 = 目标 − 沿用 − 确认复用。实付价仅供参考。',
            'Shortage = target − retained − confirmed reuse. Past prices are for reference.'
          )}
        </span>
      </div>
      <Tabs
        ariaLabel={title}
        items={[
          { value: 'budget', label: t('更新与淘汰计划', 'Replacement & retirement'), count: plans.length },
          { value: 'warranty', label: t('未来 90 天过保', 'Expiring in 90 days'), count: expiring.length },
          {
            value: 'replace',
            label: t('本季度更换提醒', 'Replacement reminders'),
            count: replacements.length,
          },
          { value: 'spares', label: t('可复用备件', 'Available spares'), count: data.spares.length },
        ]}
        value={tab}
        onChange={(v) => {
          setPage(1);
          setTab(v);
        }}
      />
      {tab === 'warranty' && (
        <div className="parts-line">
          <label>
            {t('保修状态', 'Warranty status')}{' '}
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(1);
              }}
            >
              {['expiring_soon', 'expired', 'unknown', 'in_warranty', ''].map((k) => (
                <option key={k} value={k}>
                  {k ? partLabel(k, en) : t('全部', 'All')}
                </option>
              ))}
            </select>
          </label>
          <span>
            {t('提醒区间（含首尾）', 'Inclusive window')} {data.as_of} — {data.through}
          </span>
        </div>
      )}
      {tab === 'spares' && (
        <>
          <form
            className="filter-toolbar parts-filter"
            onSubmit={(e) => {
              e.preventDefault();
              setApplied(terms);
              setPage(1);
            }}
          >
            <input
              type="search"
              aria-label={t('筛选备件', 'Filter spares')}
              placeholder={t('型号、编号或规格，如 32 GB', 'Model, ID or specs, e.g. 32 GB')}
              value={terms.q}
              onChange={(e) => setTerms({ ...terms, q: e.target.value })}
            />
            <select
              aria-label={t('配件类别', 'Category')}
              value={terms.category}
              onChange={(e) => setTerms({ ...terms, category: e.target.value })}
            >
              <option value="">{t('全部类别', 'All categories')}</option>
              {categories.map((k) => (
                <option key={k} value={k}>
                  {partLabel(k, en)}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline">
              {t('筛选', 'Apply')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setTerms({ q: '', category: '' });
                setApplied({ q: '', category: '' });
                setPage(1);
              }}
            >
              {t('清空筛选', 'Clear')}
            </Button>
          </form>
          <p className="muted">
            {t(
              '仅列出闲置且未预留的配件。请在采购计划中核对兼容性并预留。',
              'Only idle, unreserved units. Confirm compatibility before reserving in Purchases.'
            )}
          </p>
        </>
      )}
      {tab === 'replace' && (
        <p className="muted">
          {t(
            '来自实物档案。只有采购计划计入预算。',
            'From asset records. Only purchase plans contribute to the budget.'
          )}
        </p>
      )}
      <section aria-busy={query.isFetching}>
        {rows
          .slice((current - 1) * 20, current * 20)
          .map((row) =>
            'planned_on' in row ? showPlan(row) : 'part' in row ? showSpare(row) : showReview(row)
          )}
        {!rows.length && (
          <div className="empty">
            {tab === 'budget'
              ? data.hosts.some((h) => !h.retired)
                ? t(
                    '本季度暂无采购计划，可新建计划或切换基准日。',
                    'No plans yet. Create a plan or change the date.'
                  )
                : t('请先登记实体设备或显示器。', 'Register a physical device or monitor first.')
              : t('暂无匹配记录，请调整日期或筛选条件。', 'No matches. Adjust the date or filters.')}
          </div>
        )}
        {pages > 1 && (
          <div className="parts-pages">
            {rows.length} {t('条', 'items')}
            <Button
              type="button"
              variant="outline"
              disabled={current === 1}
              onClick={() => setPage(current - 1)}
            >
              {t('上一页', 'Previous')}
            </Button>
            {current} / {pages}
            <Button
              type="button"
              variant="outline"
              disabled={current === pages}
              onClick={() => setPage(current + 1)}
            >
              {t('下一页', 'Next')}
            </Button>
          </div>
        )}
      </section>
      {tab === 'budget' && data.plans.some((p) => p.cancelled) && (
        <details>
          <summary>{t('已取消计划', 'Cancelled plans')}</summary>
          {data.plans
            .filter((p) => p.cancelled)
            .map((p) => (
              <p key={p.id}>
                {p.planned_on} · {hosts.get(p.host_id)} · {partLabel(p.category, en)} · {p.reason} · {p.id}
              </p>
            ))}
        </details>
      )}
      {edit && (
        <PlanDialog
          api={api}
          en={en}
          edit={edit}
          close={() => setEdit(undefined)}
          saved={(date) => {
            setEdit(undefined);
            setTab('budget');
            setPage(1);
            if (date && (date < data.quarter_start || date > data.quarter_end)) selectDay(date);
          }}
        />
      )}
    </div>
  );
}
