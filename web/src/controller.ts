import { mountOverview, unmountOverview } from './Overview';
import { mountAssets, unmountAssets } from './Assets';
import {
  mountSettings,
  mountPersonalSettings,
  unmountSettings,
  canLeaveSettings,
  hasUnsavedSettings,
  settingsLocation,
} from './Settings';
export { canLeaveSettings } from './Settings';
import { mountSearch, unmountSearch } from './Search';
import { mountPending, unmountPending } from './Pending';
import { mountKeys, unmountKeys } from './Keys';
import { mountAudit, unmountAudit } from './Audit';
import { mountTopology, unmountTopology } from './Topology';
import { openAssetForm } from './AssetForm';
import { mountDetail, unmountDetail } from './AssetDetail';
import { openFirstRun } from './FirstRun';
import { unmountBrowse } from './Browse';
import { t, enumLabel, language } from './catalog-i18n';
import { fieldLabel } from './lib/field-labels';

const root = document.getElementById('view-root')!;
const types: Record<string, string> = {
  location: '站点',
  uplink: '网络接入',
  host: '设备与主机',
  network: '网段',
  ip: 'IP 地址',
  service: '服务',
  port: '端口',
  endpoint: '访问入口',
  version: '版本',
  credential: '凭据引用',
  note: '笔记',
  change: '变更',
  dependency: '依赖',
};
const routePaths: Record<string, string> = {
  overview: '/',
  assets: '/assets',
  services: '/assets/services',
  sites: '/assets/sites',
  hosts: '/assets/hosts',
  networks: '/assets/networks',
  topology: '/topology',
  pendingHub: '/pending',
  pending: '/pending',
  unverified: '/pending?tab=unverified',
  outdated: '/pending?tab=outdated',
  agent: '/agent',
  keys: '/agent',
  settings: '/settings',
  personal: '/settings/personal',
  changes: '/changes',
  contexts: '/contexts',
  search: '/search',
};

let pendingSearchTerm = '';
let firstRunOpen = false;

const cookie = (name: string) =>
  document.cookie
    .split('; ')
    .find((value) => value.startsWith(name + '='))
    ?.slice(name.length + 1) || '';

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  headers.set('X-Rollbook-Language', language);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (options.method && options.method !== 'GET') headers.set('X-CSRF-Token', cookie('rollbook_csrf'));
  const response = await fetch(path, { ...options, credentials: 'same-origin', headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/ldap/login') {
      window.dispatchEvent(new Event('rollbook:unauthorized'));
    }
    const fieldNames: Record<string, string> = {
      client_id: path.includes('/feishu') ? 'App ID' : 'Client ID',
      redirect_url: '回调 URL',
      secret_action: '敏感凭据',
    };
    const label = (name: string) =>
      name?.startsWith('fields.') ? fieldLabel(name, language.startsWith('en')) : t(fieldNames[name] || name);
    const fields = (data.fields || []).map(
      (field: { field: string; reason: string; expected?: string; references?: string[] }) =>
        `${label(field.field)}: ${field.reason}${
          field.expected ? ' (' + t('期望：') + field.expected + ')' : ''
        }${field.references?.length ? '; ' + t('引用方：') + field.references.join(', ') : ''}`
    );
    throw Object.assign(new Error(t(fields.join('\n') || data.message || `请求失败 (${response.status})`)), {
      fields: data.fields,
      status: response.status,
    });
  }
  return data as T;
}

const unmountAll = () => {
  unmountOverview();
  unmountAssets();
  unmountSettings();
  unmountSearch();
  unmountPending();
  unmountKeys();
  unmountAudit();
  unmountTopology();
  unmountDetail();
  unmountBrowse();
};

const showError = (value: unknown) => {
  const element = document.createElement('div');
  element.className = 'error';
  element.textContent = value instanceof Error ? value.message : String(value);
  root.replaceChildren(element);
};

export function openObject(id: string, type?: string) {
  if (type === 'part' || id.startsWith('part:')) {
    history.pushState({}, '', '/assets?tab=parts&id=' + encodeURIComponent(id));
    void navigate('assets', false);
    return;
  }
  unmountAll();
  document.querySelectorAll('#nav button').forEach((button) => {
    button.classList.remove('active');
    button.removeAttribute('aria-current');
  });
  window.dispatchEvent(new CustomEvent('rollbook:view', { detail: 'detail' }));
  root.replaceChildren();
  mountDetail(root, { id, type, api, t, enumLabel, types, open: openObject, navigate });
}

const assetForm = (type: string, prefill?: Record<string, string>) =>
  openAssetForm(type, null, api, t, enumLabel, types, openObject, prefill);

export function openNewAsset(type = 'host') {
  assetForm(type);
}

export function resolveMenuView(view: string): string {
  if (['pending', 'unverified', 'outdated'].includes(view)) return 'pendingHub';
  if (['services', 'sites', 'hosts', 'networks'].includes(view)) return 'assets';
  if (['changes', 'contexts'].includes(view)) return 'changes';
  return view;
}

export async function navigate(view: string, push = true, confirmed = false) {
  if (!confirmed && root.querySelector('.settings-page') && view !== 'settings') {
    if (!(await canLeaveSettings())) return;
  }
  if (view === 'settings' && root.querySelector('.settings-page')) {
    history.pushState({}, '', '/settings');
    window.dispatchEvent(new Event('rollbook:settings-location'));
    return;
  }
  unmountAll();
  const target = routePaths[view];
  if (push && target && target !== location.pathname + location.search) {
    history.pushState({}, '', target);
  }
  const menuView = resolveMenuView(view);

  document.querySelectorAll<HTMLButtonElement>('#nav button[data-view]').forEach((button) => {
    const active = button.dataset.view === menuView;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  window.dispatchEvent(new CustomEvent('rollbook:view', { detail: menuView }));
  root.replaceChildren();
  try {
    switch (view) {
      case 'overview':
        mountOverview(
          root,
          api,
          navigate,
          (term) => {
            setSearchQuery(term);
            void navigate('search');
          },
          () => assetForm('location'),
          (siteID) => {
            history.pushState({}, '', routePaths.topology + '?site=' + encodeURIComponent(siteID));
            void navigate('topology', false);
          }
        );
        break;
      case 'assets':
        mountAssets(root, api, assetForm, openObject, enumLabel);
        break;
      case 'services':
        mountAssets(root, api, assetForm, openObject, enumLabel, 'service');
        break;
      case 'sites':
        mountAssets(root, api, assetForm, openObject, enumLabel, 'location');
        break;
      case 'hosts':
        mountAssets(root, api, assetForm, openObject, enumLabel, 'host', 'tree');
        break;
      case 'networks':
        mountAssets(root, api, assetForm, openObject, enumLabel, 'network');
        break;
      case 'topology':
        mountTopology(root, api, openObject);
        break;
      case 'pendingHub':
      case 'pending':
      case 'unverified':
      case 'outdated':
        mountPending(root, api, openObject, navigate, view === 'pendingHub' ? 'pending' : view);
        break;
      case 'agent':
      case 'keys':
        mountKeys(root, api);
        break;
      case 'settings':
        mountSettings(root, api, () => window.dispatchEvent(new Event('rollbook:unauthorized')));
        break;
      case 'personal':
        mountPersonalSettings(root);
        break;
      case 'search':
        mountSearch(root, api, openObject, pendingSearchTerm);
        pendingSearchTerm = '';
        break;
      case 'changes':
      case 'contexts':
        mountAudit(root, view, api, openObject, (nextView) => void navigate(nextView));
        break;
    }
  } catch (cause) {
    showError(cause);
  }
}

export function setSearchQuery(value: string) {
  pendingSearchTerm = value;
}

export function buildVersionLabel(info: { version?: string; commit?: string }) {
  const version = String(info?.version || '').trim();
  const commit = String(info?.commit || '')
    .trim()
    .match(/^[0-9a-f]{7}/i)?.[0]
    .toLowerCase();
  if (/^v\d+\.\d+\.\d+$/.test(version)) return `Rollbook ${version}`;
  if (version === 'main' || version === 'dev') return `Rollbook ${version}${commit ? ' ' + commit : ''}`;
  return 'Rollbook';
}

export async function showFirstRun() {
  if (firstRunOpen) return;
  try {
    const sites = await api<any[]>('/api/browse?type=location');
    if (sites.length) return;
    firstRunOpen = true;
    openFirstRun(
      api,
      t,
      () => assetForm('location'),
      () => void navigate('sites'),
      () => {
        firstRunOpen = false;
      }
    );
  } catch (cause) {
    console.error('首次引导检查失败', cause);
  }
}

function routeFromLocation() {
  const path = location.pathname;
  const tab = new URLSearchParams(location.search).get('tab');
  if (path === '/pending') return tab === 'unverified' ? 'unverified' : tab === 'outdated' ? 'outdated' : 'pendingHub';
  return Object.keys(routePaths).find((key) => routePaths[key] === path) || 'overview';
}

window.addEventListener('popstate', () => {
  const next = location.pathname + location.search;
  if (location.pathname === '/settings' && root.querySelector('.settings-page')) {
    window.dispatchEvent(new Event('rollbook:settings-location'));
    return;
  }
  if (root.querySelector('.settings-page') && hasUnsavedSettings()) {
    history.pushState({}, '', settingsLocation());
    void canLeaveSettings().then((ok) => {
      if (!ok) return;
      history.pushState({}, '', next);
      void navigate(routeFromLocation(), false, true);
    });
    return;
  }
  void navigate(routeFromLocation(), false, true);
});
