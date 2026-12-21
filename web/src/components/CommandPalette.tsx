import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Bot,
  Boxes,
  GitBranch,
  History,
  Layers,
  LayoutDashboard,
  ListTodo,
  MapPin,
  Moon,
  Network,
  Plus,
  Search,
  Server,
  Settings,
  Sun,
  User,
  X,
} from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { typeLabel } from '../lib/field-labels';
import { enumLabel } from '../catalog-i18n';

export type SearchHit = {
  id: string;
  type: string;
  name: string;
  status?: string;
  site_id?: string;
  site_name?: string;
  host_id?: string;
  host_name?: string;
  primary_ip?: string;
  kind?: string;
  endpoints?: string[];
};

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: <T>(path: string, options?: RequestInit) => Promise<T>;
  effectiveTheme: 'light' | 'dark';
  onNavigate: (view: string) => void;
  onOpenAsset: (id: string, type: string) => void;
  onOpenFullSearch: (query: string) => void;
  onCreateAsset: () => void;
  onToggleTheme: () => void;
  restoreFocusTarget?: HTMLElement | null;
};

type ResultPaletteItem = {
  key: string;
  group: 'results';
  hit: SearchHit;
};

type CommandPaletteItem = {
  key: string;
  group: 'nav' | 'actions';
  label: string;
  subtitle?: string;
  keywords: string;
  icon: React.ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }>;
  run: () => void;
};

type PaletteItem = ResultPaletteItem | CommandPaletteItem;

function safeURL(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.host && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function CommandPalette({
  open,
  onOpenChange,
  api,
  effectiveTheme,
  onNavigate,
  onOpenAsset,
  onOpenFullSearch,
  onCreateAsset,
  onToggleTheme,
  restoreFocusTarget,
}: CommandPaletteProps) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const tx = (zh: string, english: string) => (en ? english : zh);

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const skipRestoreFocusRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    skipRestoreFocusRef.current = false;
    setActiveIndex(0);
  }, [open]);

  const trimmed = query.trim();
  const normalizedQuery = trimmed.toLocaleLowerCase();
  const isDebouncing = trimmed.length > 0 && trimmed !== debounced;
  const hasFreshQuery = trimmed.length > 0 && trimmed === debounced;

  useEffect(() => {
    if (!open) return;
    if (!trimmed) {
      setDebounced('');
      return;
    }
    const timer = window.setTimeout(() => setDebounced(trimmed), 160);
    return () => window.clearTimeout(timer);
  }, [trimmed, open]);

  const searchQuery = useQuery({
    queryKey: ['command-palette-search', debounced],
    enabled: open && hasFreshQuery,
    queryFn: () => api<SearchHit[]>('/api/search?q=' + encodeURIComponent(debounced)),
    staleTime: 10000,
  });

  const isSearching =
    trimmed.length > 0 && (isDebouncing || searchQuery.isLoading || (hasFreshQuery && searchQuery.isPending));

  const closeAndRun = (action: () => void, restoreFocus = false) => {
    skipRestoreFocusRef.current = !restoreFocus;
    onOpenChange(false);
    setQuery('');
    setDebounced('');
    window.setTimeout(action, 0);
  };

  const navItems = useMemo<CommandPaletteItem[]>(
    () => [
      {
        key: 'nav-overview',
        group: 'nav',
        label: tx('总览', 'Overview'),
        subtitle: '/',
        keywords: '总览 overview home dashboard 首页',
        icon: LayoutDashboard,
        run: () => closeAndRun(() => onNavigate('overview')),
      },
      {
        key: 'nav-assets',
        group: 'nav',
        label: tx('资产维护', 'Manage assets'),
        subtitle: '/assets',
        keywords: '资产维护 资产 assets catalog 清册',
        icon: Boxes,
        run: () => closeAndRun(() => onNavigate('assets')),
      },
      {
        key: 'nav-sites',
        group: 'nav',
        label: tx('站点', 'Sites'),
        subtitle: '/assets/sites',
        keywords: '站点 位置 sites locations',
        icon: MapPin,
        run: () => closeAndRun(() => onNavigate('sites')),
      },
      {
        key: 'nav-hosts',
        group: 'nav',
        label: tx('设备与主机', 'Devices & hosts'),
        subtitle: '/assets/hosts',
        keywords: '设备与主机 设备 主机 hosts devices servers',
        icon: Server,
        run: () => closeAndRun(() => onNavigate('hosts')),
      },
      {
        key: 'nav-networks',
        group: 'nav',
        label: tx('网段', 'Networks'),
        subtitle: '/assets/networks',
        keywords: '网段 cidr networks subnets vlan',
        icon: Network,
        run: () => closeAndRun(() => onNavigate('networks')),
      },
      {
        key: 'nav-services',
        group: 'nav',
        label: tx('服务', 'Services'),
        subtitle: '/assets/services',
        keywords: '服务 services apps',
        icon: Layers,
        run: () => closeAndRun(() => onNavigate('services')),
      },
      {
        key: 'nav-topology',
        group: 'nav',
        label: tx('拓扑', 'Topology'),
        subtitle: '/topology',
        keywords: '拓扑 访问链 影响面 topology graph map',
        icon: GitBranch,
        run: () => closeAndRun(() => onNavigate('topology')),
      },
      {
        key: 'nav-pending',
        group: 'nav',
        label: tx('待处理', 'To do'),
        subtitle: '/pending',
        keywords: '待处理 待确认 待核实 有新版本 pending todo proposals versions',
        icon: ListTodo,
        run: () => closeAndRun(() => onNavigate('pendingHub')),
      },
      {
        key: 'nav-changes',
        group: 'nav',
        label: tx('变更与上下文', 'Changes & context'),
        subtitle: '/changes',
        keywords: '变更与上下文 变更 审计 上下文 changes audit contexts',
        icon: History,
        run: () => closeAndRun(() => onNavigate('changes')),
      },
      {
        key: 'nav-agent',
        group: 'nav',
        label: tx('Agent 接入', 'Agent access'),
        subtitle: '/agent',
        keywords: 'agent 接入 api key mcp skill cli',
        icon: Bot,
        run: () => closeAndRun(() => onNavigate('agent')),
      },
      {
        key: 'nav-settings',
        group: 'nav',
        label: tx('系统设置', 'System settings'),
        subtitle: '/settings',
        keywords: '系统设置 设置 认证 备份 settings auth backup ldap oidc feishu',
        icon: Settings,
        run: () => closeAndRun(() => onNavigate('settings')),
      },
      {
        key: 'nav-personal',
        group: 'nav',
        label: tx('个人设置', 'Personal settings'),
        subtitle: '/settings/personal',
        keywords: '个人设置 账号 密码 偏好 personal account profile password',
        icon: User,
        run: () => closeAndRun(() => onNavigate('personal')),
      },
    ],
    [en, onNavigate]
  );

  const actionItems = useMemo<CommandPaletteItem[]>(
    () => [
      {
        key: 'action-create-asset',
        group: 'actions',
        label: tx('登记资产', 'Register asset'),
        subtitle: tx('新建设备与主机', 'Create device or host'),
        keywords: '登记资产 新建 资产 主机 设备 create add register new asset host',
        icon: Plus,
        run: () => closeAndRun(() => onCreateAsset()),
      },
      {
        key: 'action-toggle-theme',
        group: 'actions',
        label: tx('切换浅/深主题', 'Toggle light / dark theme'),
        subtitle:
          effectiveTheme === 'dark'
            ? tx('当前深色 → 切换为浅色', 'Dark → Switch to light')
            : tx('当前浅色 → 切换为深色', 'Light → Switch to dark'),
        keywords: '切换浅深主题 主题 浅色 深色 暗色 theme dark light mode appearance',
        icon: effectiveTheme === 'dark' ? Sun : Moon,
        run: () => {
          onToggleTheme();
          skipRestoreFocusRef.current = false;
          onOpenChange(false);
        },
      },
    ],
    [en, effectiveTheme, onCreateAsset, onToggleTheme, onOpenChange]
  );

  const items = useMemo<PaletteItem[]>(() => {
    if (!trimmed) {
      return [...navItems, ...actionItems];
    }
    const resultItems: PaletteItem[] = hasFreshQuery
      ? (searchQuery.data || []).slice(0, 12).map((hit) => ({
          key: `hit-${hit.id}`,
          group: 'results',
          hit,
        }))
      : [];
    const matchingNav = navItems.filter(
      (item) =>
        item.label.toLocaleLowerCase().includes(normalizedQuery) ||
        item.keywords.toLocaleLowerCase().includes(normalizedQuery)
    );
    const matchingActions = actionItems.filter(
      (item) =>
        item.label.toLocaleLowerCase().includes(normalizedQuery) ||
        item.keywords.toLocaleLowerCase().includes(normalizedQuery)
    );
    return [...resultItems, ...matchingNav, ...matchingActions];
  }, [trimmed, hasFreshQuery, normalizedQuery, searchQuery.data, navItems, actionItems]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed, debounced, searchQuery.data]);

  useEffect(() => {
    if (!open || !items.length) return;
    const clamped = Math.min(activeIndex, items.length - 1);
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
      return;
    }
    const active = items[clamped];
    if (!active) return;
    const element = listRef.current?.querySelector<HTMLElement>(`[data-option-key="${CSS.escape(active.key)}"]`);
    element?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, items, open]);

  const executeItem = (item: PaletteItem) => {
    if (item.group === 'results') {
      closeAndRun(() => onOpenAsset(item.hit.id, item.hit.type));
      return;
    }
    item.run();
  };

  const openFullSearch = () => {
    const targetQuery = query.trim();
    closeAndRun(() => onOpenFullSearch(targetQuery));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      if (!items.length) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      if (!items.length) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if ((event.shiftKey || event.metaKey || event.ctrlKey) && trimmed) {
        openFullSearch();
        return;
      }
      const selected = items[activeIndex];
      if (selected) {
        executeItem(selected);
      } else if (trimmed) {
        openFullSearch();
      }
    }
  };

  const activeItem = items[activeIndex];
  const resultGroup = items.filter((item): item is ResultPaletteItem => item.group === 'results');
  const navGroup = items.filter((item): item is CommandPaletteItem => item.group === 'nav');
  const actionGroup = items.filter((item): item is CommandPaletteItem => item.group === 'actions');

  const indexOfKey = (key: string) => items.findIndex((item) => item.key === key);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop command-palette-backdrop" />
        <Dialog.Content
          className="command-palette"
          aria-label={tx('全局命令与搜索面板', 'Command palette')}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (skipRestoreFocusRef.current) {
              event.preventDefault();
              return;
            }
            if (restoreFocusTarget && document.contains(restoreFocusTarget)) {
              event.preventDefault();
              restoreFocusTarget.focus();
            }
          }}
        >
          <Dialog.Title className="sr-only">
            {tx('命令面板与全局搜索', 'Command palette and global search')}
          </Dialog.Title>
          <Dialog.Description className="sr-only">
            {tx(
              '输入关键词实时搜索 IP、主机、服务、网段、站点或访问入口，使用方向键选择，按回车直达。',
              'Type to search IPs, hosts, services, networks, sites, or endpoints. Use arrow keys and Enter to select.'
            )}
          </Dialog.Description>

          <div className="command-palette-head">
            <Search size={18} className="command-palette-search-icon" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              className="command-palette-input"
              role="combobox"
              aria-expanded="true"
              aria-controls="command-palette-listbox"
              aria-autocomplete="list"
              aria-activedescendant={activeItem ? `cp-opt-${activeItem.key}` : undefined}
              aria-label={tx('搜索资产或命令', 'Search assets or commands')}
              placeholder={tx('搜索 IP、主机、服务、网段或命令…', 'Search IP, host, service, network, or command…')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleKeyDown}
              autoComplete="off"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                className="command-palette-clear"
                aria-label={tx('清空输入', 'Clear input')}
                onClick={() => {
                  setQuery('');
                  setDebounced('');
                  inputRef.current?.focus();
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
            <Dialog.Close asChild>
              <button
                type="button"
                className="command-palette-close"
                aria-label={tx('关闭命令面板', 'Close command palette')}
              >
                <kbd aria-hidden="true">ESC</kbd>
              </button>
            </Dialog.Close>
          </div>

          <div
            ref={listRef}
            id="command-palette-listbox"
            className="command-palette-body"
            role="listbox"
            aria-label={tx('搜索结果与快捷命令', 'Search results and quick commands')}
          >
            {isSearching && (
              <div className="command-palette-status" role="status" aria-live="polite">
                {tx('正在搜索…', 'Searching…')}
              </div>
            )}

            {hasFreshQuery && !isSearching && searchQuery.isError && (
              <div className="command-palette-error" role="alert">
                <span>{tx('检索失败，请重试。', 'Search failed. Please retry.')}</span>
                <Button variant="outline" size="compact" type="button" onClick={() => void searchQuery.refetch()}>
                  {tx('重试', 'Retry')}
                </Button>
              </div>
            )}

            {resultGroup.length > 0 && (
              <div className="command-palette-group" role="group" aria-label={tx('资产结果', 'Asset results')}>
                <div className="command-palette-group-title">
                  <span>{tx('资产结果', 'Asset results')}</span>
                  <span className="tabular-nums">{searchQuery.data?.length || resultGroup.length}</span>
                </div>
                {resultGroup.map((item) => {
                  const idx = indexOfKey(item.key);
                  const active = idx === activeIndex;
                  const { hit } = item;
                  const contextParts = [
                    hit.type === 'part' ? hit.id : '',
                    hit.site_name,
                    hit.host_name && hit.type !== 'host' ? hit.host_name : '',
                    hit.kind ? enumLabel('kind', hit.kind) : '',
                  ].filter(Boolean);
                  const firstSafeEndpoint = hit.endpoints?.map((ep) => safeURL(ep)).find(Boolean);
                  return (
                    <div
                      key={item.key}
                      id={`cp-opt-${item.key}`}
                      data-option-key={item.key}
                      role="option"
                      aria-selected={active}
                      className={'command-palette-item' + (active ? ' is-active' : '')}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                    >
                      <Badge tone="selected" className="command-palette-type">
                        {typeLabel(hit.type, en)}
                      </Badge>
                      <div className="command-palette-item-main">
                        <span className="command-palette-item-title">{hit.name || hit.id}</span>
                        {(contextParts.length > 0 || firstSafeEndpoint) && (
                          <span className="command-palette-item-meta">
                            {contextParts.join(' · ')}
                            {firstSafeEndpoint && !contextParts.length ? firstSafeEndpoint : ''}
                          </span>
                        )}
                      </div>
                      {hit.primary_ip && (
                        <span className="command-palette-ip mono">{hit.primary_ip}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {hasFreshQuery && !isSearching && !searchQuery.isError && resultGroup.length === 0 && (
              <div className="command-palette-empty">
                {tx('没有匹配的资产记录', 'No matching assets')}
              </div>
            )}

            {navGroup.length > 0 && (
              <div className="command-palette-group" role="group" aria-label={tx('快捷导航', 'Quick navigation')}>
                <div className="command-palette-group-title">
                  <span>{tx('快捷导航', 'Quick navigation')}</span>
                </div>
                {navGroup.map((item) => {
                  const idx = indexOfKey(item.key);
                  const active = idx === activeIndex;
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.key}
                      id={`cp-opt-${item.key}`}
                      data-option-key={item.key}
                      role="option"
                      aria-selected={active}
                      className={'command-palette-item' + (active ? ' is-active' : '')}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                    >
                      <Icon size={16} aria-hidden="true" />
                      <div className="command-palette-item-main">
                        <span className="command-palette-item-title">{item.label}</span>
                      </div>
                      {item.subtitle && (
                        <span className="command-palette-item-path mono">{item.subtitle}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {actionGroup.length > 0 && (
              <div className="command-palette-group" role="group" aria-label={tx('高频动作', 'Quick actions')}>
                <div className="command-palette-group-title">
                  <span>{tx('高频动作', 'Quick actions')}</span>
                </div>
                {actionGroup.map((item) => {
                  const idx = indexOfKey(item.key);
                  const active = idx === activeIndex;
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.key}
                      id={`cp-opt-${item.key}`}
                      data-option-key={item.key}
                      role="option"
                      aria-selected={active}
                      className={'command-palette-item' + (active ? ' is-active' : '')}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                    >
                      <Icon size={16} aria-hidden="true" />
                      <div className="command-palette-item-main">
                        <span className="command-palette-item-title">{item.label}</span>
                        {item.subtitle && (
                          <span className="command-palette-item-meta">{item.subtitle}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="command-palette-footer">
            <div className="command-palette-hints" aria-hidden="true">
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd> {tx('选择', 'Navigate')}
              </span>
              <span>
                <kbd>↵</kbd> {tx('打开', 'Open')}
              </span>
              <span>
                <kbd>Esc</kbd> {tx('关闭', 'Close')}
              </span>
            </div>
            <button
              type="button"
              className="command-palette-full-search"
              onClick={openFullSearch}
            >
              <span>
                {trimmed
                  ? tx(`在完整搜索页查看「${trimmed}」全部结果`, `View all results for “${trimmed}”`)
                  : tx('在完整搜索页查看全部结果', 'View all results in full search')}
              </span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
