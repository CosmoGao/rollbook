import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import i18next from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Menu,
  X,
  Search,
  Sun,
  Moon,
  Monitor,
  LayoutDashboard,
  Boxes,
  Network,
  ListTodo,
  History,
  Bot,
  Settings,
  KeyRound,
  Send,
} from 'lucide-react';
import { BrandMark } from './components/ui/brand-mark';
import { Button } from './components/ui/button';
import { CommandPalette } from './components/CommandPalette';
import { AppOverlayHost, openConfirm } from './components/ui/dialog-service';
import { DropdownMenu, DropdownMenuSeparator } from './components/ui/dropdown-menu';
import { queryClient } from './lib/query-client';
import './style.css';
import { authEn } from './auth-i18n';

const zh = {
  overview: '总览',
  assets: '资产',
  topology: '拓扑',
  pendingHub: '待处理',
  changes: '变更与上下文',
  agent: 'Agent 接入',
  settings: '设置',
  search: '全局搜索',
};
const en = {
  overview: 'Overview',
  assets: 'Assets',
  topology: 'Topology',
  pendingHub: 'To do',
  changes: 'Changes & context',
  agent: 'Agent access',
  settings: 'Settings',
  search: 'Search',
  服务与资产清册: 'Service and asset catalog',
  待确认: 'Pending review',
  待核实: 'Needs verification',
  有新版本: 'New versions',
  站点: 'Sites',
  主机: 'Hosts',
  网段: 'Networks',
  服务: 'Services',
  正在加载: 'Loading',
  加载失败: 'Failed to load',
  点击重试: 'Click to retry',
  共享上下文: 'Shared context',
  查看全部: 'View all',
  最近变更: 'Recent changes',
  暂无记录: 'No records yet',
  资产维护: 'Manage assets',
  '按类型查看、新建和维护清册。': 'View, create, and maintain catalog assets by type.',
  主机浏览树: 'Host tree',
  新建: 'New',
  重试: 'Retry',
  '暂无记录，可从这里新建': 'No records yet; create one here',
  '账号、备份与恢复': 'Account, backup and restore',
  账号与数据: 'Account and data',
  备份与恢复: 'Backup and restore',
  改密码: 'Change password',
  退出所有设备: 'Sign out everywhere',
  语言: 'Language',
  清册: 'Catalog',
  登录清册: 'Sign in to Rollbook',
  '用管理员账号查看服务与资产。': 'Sign in with your administrator account to view services and assets.',
  '当前为 HTTP 模式': 'HTTP mode',
  '当前为 HTTP 模式：口令和 Key 会在网络中明文传输，仅限可信内网使用。':
    'HTTP mode: passwords and keys travel unencrypted. Use only on a trusted network.',
  账号: 'Username',
  密码: 'Password',
  登录: 'Sign in',
  退出登录: 'Sign out',
  退出: 'Sign out',
  修改密码: 'Change password',
  当前密码: 'Current password',
  新密码: 'New password',
  修改并重新登录: 'Change password and sign in again',
  '至少 8 个字符；大写、小写、数字、符号至少三类；不得包含用户名或使用常见弱口令；最多 72 字节。':
    'At least 8 characters; use three of uppercase, lowercase, digits and symbols; do not include your username or use a common password; at most 72 bytes.',
  '退出所有清册浏览器会话（包括当前会话）？这不会退出上游 SSO，也不会撤销 API Key。':
    'Sign out of all Rollbook browser sessions, including this one? Upstream SSO and API Keys are unaffected.',
  '搜索 IP、服务…': 'Search IP or service…',
  '搜索 IP、服务或命令…': 'Search IP, service, or command…',
  打开命令面板: 'Open command palette',
  搜索: 'Search',
  取消: 'Cancel',
  切换主题: 'Change theme',
  切换到浅色: 'Switch to light',
  切换到深色: 'Switch to dark',
  外观主题: 'Theme',
  界面语言: 'Language',
  界面偏好: 'Interface preferences',
  浅色: 'Light',
  深色: 'Dark',
  跟随系统: 'Follow system',
  打开菜单: 'Open menu',
  个人设置: 'Personal settings',
  系统配置与数据管理: 'System configuration and data management',
  打开备份与恢复: 'Open backup and restore',
  查看账号与管理清册会话: 'View your account and manage Rollbook sessions',
  账号信息: 'Account information',
  登录身份: 'Identity type',
  认证提供方: 'Authentication provider',
  '此账号的密码由上游身份提供方管理，请在上游修改。':
    'This account’s password is managed by the identity provider. Change it there.',
  清册会话: 'Rollbook sessions',
  '退出所有设备会撤销所有清册浏览器会话，包括当前会话；不会退出上游 SSO，也不会撤销 API Key。':
    'Signing out everywhere revokes all Rollbook browser sessions, including this one. It does not sign out of upstream SSO or revoke API Keys.',
  账号操作: 'Account actions',
  本地账号: 'Local account',
  外部账号: 'External account',
  混合账号: 'Mixed account',
  或通过第三方登录: 'Or continue with',
  '使用 LDAP 账号登录': 'Sign in with your LDAP account',
};

const stored = localStorage.getItem('rollbook.language') || (navigator.language.startsWith('en') ? 'en' : 'zh-CN');
i18next
  .use(initReactI18next)
  .init({
    lng: stored,
    fallbackLng: 'zh-CN',
    resources: { 'zh-CN': { translation: zh }, en: { translation: { ...en, ...authEn } } },
    interpolation: { escapeValue: false },
  });

type Legacy = typeof import('./controller');
type ThemeChoice = 'light' | 'dark' | 'system';

function initialView() {
  const path = location.pathname;
  if (path === '/pending') {
    const tab = new URLSearchParams(location.search).get('tab');
    return tab === 'unverified' ? 'unverified' : tab === 'outdated' ? 'outdated' : 'pendingHub';
  }
  return (
    (
      {
        '/': 'overview',
        '/assets': 'assets',
        '/assets/services': 'services',
        '/assets/sites': 'sites',
        '/assets/hosts': 'hosts',
        '/assets/networks': 'networks',
        '/topology': 'topology',
        '/agent': 'agent',
        '/settings': 'settings',
        '/settings/personal': 'personal',
        '/changes': 'changes',
        '/contexts': 'contexts',
        '/search': 'search',
      } as Record<string, string>
    )[path] || 'overview'
  );
}

function readTheme(): ThemeChoice {
  try {
    const value = localStorage.getItem('rollbook.theme');
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

function resolveTheme(choice: ThemeChoice, media: MediaQueryList): 'light' | 'dark' {
  return choice === 'system' ? (media.matches ? 'dark' : 'light') : choice;
}

function ThemeControl({
  choice,
  onChange,
  className,
}: {
  choice: ThemeChoice;
  onChange: (choice: ThemeChoice) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const Icon = choice === 'light' ? Sun : choice === 'dark' ? Moon : Monitor;
  return (
    <label className={'theme-control ' + (className || '')}>
      <Icon size={18} aria-hidden="true" />
      <select
        aria-label={t('切换主题')}
        value={choice}
        onChange={(event) => onChange(event.target.value as ThemeChoice)}
      >
        <option value="light">{t('浅色')}</option>
        <option value="dark">{t('深色')}</option>
        <option value="system">{t('跟随系统')}</option>
      </select>
    </label>
  );
}

function App() {
  const { t, i18n } = useTranslation();
  const [legacy, setLegacy] = useState<Legacy | null>(null);
  const [session, setSession] = useState<string | null>(null);
  const sessionRef = useRef<string | null>(session);
  sessionRef.current = session;
  const [canChangePassword, setCanChangePassword] = useState(true);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [authLoading, setAuthLoading] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [httpRisk, setHttpRisk] = useState(false);
  const [build, setBuild] = useState('Rollbook');
  const [configReady, setConfigReady] = useState(false);
  const [loginMethods, setLoginMethods] = useState({ local: true, ldap: false, oidc: false, feishu: false });
  const [loginMethod, setLoginMethod] = useState<'local' | 'ldap'>('local');
  const [theme, setTheme] = useState<ThemeChoice>(readTheme);
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    resolveTheme(readTheme(), matchMedia('(prefers-color-scheme: dark)'))
  );
  const [mobile, setMobile] = useState(false);
  const [term, setTerm] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteRestoreTarget, setPaletteRestoreTarget] = useState<HTMLElement | null>(null);
  const [currentView, setCurrentView] = useState('overview');
  const [loginBusy, setLoginBusy] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  const pendingCount = useQuery({
    queryKey: ['pending-count'],
    enabled: !!session,
    queryFn: async () => {
      const paths = [
        '/api/changes?state=' + encodeURIComponent('待确认'),
        '/api/assets/unverified',
        '/api/versions/outdated',
      ];
      const results = await Promise.all(
        paths.map(async (path) => {
          const response = await fetch(path, { credentials: 'same-origin' });
          if (!response.ok) return 0;
          const data = await response.json();
          return Array.isArray(data) ? data.length : 0;
        })
      );
      return results.reduce((a, b) => a + b, 0);
    },
    refetchInterval: 30000,
  });

  const nav = (view: string) => {
    if (legacy) void legacy.navigate(view);
    else void import('./controller').then((mod) => mod.navigate(view));
    setMobile(false);
  };

  useEffect(() => {
    let active = true;
    import('./controller').then(async (mod) => {
      if (!active) return;
      setLegacy(mod);
      mod
        .api('/api/config')
        .then((config) => {
          if (active) {
            setHttpRisk(!!config.http_risk);
            if (config.login_methods) {
              setLoginMethods(config.login_methods);
              if (!config.login_methods.local && config.login_methods.ldap) setLoginMethod('ldap');
            }
          }
        })
        .catch((error) => {
          if (active) setLoginError(String(error.message || error));
        })
        .finally(() => {
          if (active) setConfigReady(true);
        });
      mod
        .api('/api/version')
        .then((info) => {
          if (active) setBuild(mod.buildVersionLabel(info));
        })
        .catch(() => {});
      try {
        const info = await mod.api('/api/auth/session');
        if (active) {
          flushSync(() => setSession(info.login));
          setCanChangePassword(info.can_change_password !== false);
          const view = initialView();
          void mod.navigate(view, false);
          setCurrentView(mod.resolveMenuView(view));
          if (view === 'overview') void mod.showFirstRun();
        }
      } catch {
        if (active) setSession(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 退出登录或会话失效重新进入登录态时，重新读取服务端生效方式；保存身份源后无需刷新页面。
  useEffect(() => {
    if (!legacy || authLoading || session !== null || configReady) return;
    let active = true;
    legacy
      .api('/api/config')
      .then((config) => {
        if (!active) return;
        setHttpRisk(!!config.http_risk);
        if (config.login_methods) {
          const methods = config.login_methods;
          setLoginMethods(methods);
          setLoginMethod((current) =>
            current === 'ldap' && methods.ldap ? 'ldap' : methods.local ? 'local' : methods.ldap ? 'ldap' : 'local'
          );
        }
        setLoginError('');
      })
      .catch((error) => {
        if (active) setLoginError(String(error instanceof Error ? error.message : error));
      })
      .finally(() => {
        if (active) setConfigReady(true);
      });
    return () => {
      active = false;
    };
  }, [legacy, authLoading, session, configReady]);

  useEffect(() => {
    const unauthorized = () => {
      const hadSession = sessionRef.current !== null;
      sessionRef.current = null;
      setTerm('');
      setPaletteOpen(false);
      setAccountOpen(false);
      setPasswordOpen(false);
      setMobile(false);
      if (hadSession) setConfigReady(false);
      setSession(null);
    };
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ['pending-count'] });
    window.addEventListener('rollbook:unauthorized', unauthorized);
    window.addEventListener('rollbook:session', refresh);
    return () => {
      window.removeEventListener('rollbook:unauthorized', unauthorized);
      window.removeEventListener('rollbook:session', refresh);
    };
  }, []);

  useEffect(() => {
    const listener = (event: Event) => setTerm((event as CustomEvent<string>).detail);
    window.addEventListener('rollbook:search-term', listener);
    return () => window.removeEventListener('rollbook:search-term', listener);
  }, []);

  const changeTheme = (choice: ThemeChoice) => {
    const resolved = resolveTheme(choice, matchMedia('(prefers-color-scheme: dark)'));
    document.documentElement.dataset.theme = resolved;
    setEffectiveTheme(resolved);
    try {
      localStorage.setItem('rollbook.theme', choice);
    } catch {}
    setTheme(choice);
  };

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = resolveTheme(theme, media);
      document.documentElement.dataset.theme = resolved;
      setEffectiveTheme(resolved);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    const onThemeEvent = (event: Event) => {
      const choice = (event as CustomEvent<ThemeChoice>).detail;
      if (choice === 'light' || choice === 'dark' || choice === 'system') {
        changeTheme(choice);
      }
    };
    window.addEventListener('rollbook:theme-change', onThemeEvent);
    return () => window.removeEventListener('rollbook:theme-change', onThemeEvent);
  }, []);

  useEffect(() => {
    const onView = (event: Event) => {
      const nextView = (event as CustomEvent<string>).detail;
      setCurrentView(nextView);
      if (nextView !== 'search') setTerm('');
    };
    window.addEventListener('rollbook:view', onView);
    return () => window.removeEventListener('rollbook:view', onView);
  }, []);

  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);

  const openPalette = (trigger?: HTMLElement | null) => {
    if (!session) return;
    const target =
      trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setPaletteRestoreTarget(target);
    setPaletteOpen(true);
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (!session) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (paletteOpen) {
          setPaletteOpen(false);
        } else {
          openPalette();
        }
      }
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [session, paletteOpen]);

  const setLanguage = async (value: string) => {
    if (legacy && !(await legacy.canLeaveSettings())) return;
    localStorage.setItem('rollbook.language', value);
    location.reload();
  };

  useEffect(() => {
    const onLangEvent = (event: Event) => {
      const value = (event as CustomEvent<string>).detail;
      if (value) void setLanguage(value);
    };
    window.addEventListener('rollbook:language-change', onLangEvent);
    return () => window.removeEventListener('rollbook:language-change', onLangEvent);
  }, [legacy]);

  const login = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!legacy) return;
    setLoginError('');
    setLoginBusy(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const result = await legacy.api(loginMethod === 'ldap' ? '/api/auth/ldap/login' : '/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ login: data.get('login'), password: data.get('password') }),
      });
      form.reset();
      flushSync(() => setSession(result.login));
      try {
        const info = await legacy.api('/api/auth/session');
        setCanChangePassword(info.can_change_password !== false);
      } catch {
        setCanChangePassword(false);
      }
      window.dispatchEvent(new Event('rollbook:session'));
      nav('overview');
      void legacy.showFirstRun();
    } catch (error) {
      setLoginError(String(error instanceof Error ? error.message : error));
    } finally {
      setLoginBusy(false);
    }
  };

  const logout = async () => {
    if (!legacy || !(await legacy.canLeaveSettings())) return;
    setAccountError('');
    try {
      await legacy.api('/api/auth/logout', { method: 'POST' });
      setTerm('');
      setPaletteOpen(false);
      setAccountOpen(false);
      setMobile(false);
      setConfigReady(false);
      setSession(null);
      history.pushState({}, '', '/');
    } catch (error) {
      setAccountError(String(error instanceof Error ? error.message : error));
    }
  };

  const logoutAll = async () => {
    if (!legacy || !(await legacy.canLeaveSettings())) return;
    setAccountOpen(false);
    const confirmed = await openConfirm({
      title: t('退出所有设备'),
      description: t('退出所有清册浏览器会话（包括当前会话）？这不会退出上游 SSO，也不会撤销 API Key。'),
      confirmLabel: t('退出所有设备'),
      cancelLabel: t('取消'),
      destructive: true,
    });
    if (!confirmed) return;
    setAccountError('');
    try {
      await legacy.api('/api/auth/logout-all', { method: 'POST' });
      setTerm('');
      setPaletteOpen(false);
      setMobile(false);
      setConfigReady(false);
      setSession(null);
      history.pushState({}, '', '/');
    } catch (error) {
      setAccountError(String(error instanceof Error ? error.message : error));
    }
  };

  const changePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!legacy || !canChangePassword || !(await legacy.canLeaveSettings())) return;
    setPasswordBusy(true);
    setPasswordError('');
    try {
      const data = new FormData(form);
      await legacy.api('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ old_password: data.get('old'), new_password: data.get('next') }),
      });
      setPasswordOpen(false);
      setTerm('');
      setPaletteOpen(false);
      setAccountOpen(false);
      setMobile(false);
      setConfigReady(false);
      setSession(null);
    } catch (error) {
      setPasswordError(String(error instanceof Error ? error.message : error));
    } finally {
      setPasswordBusy(false);
    }
  };

  useEffect(() => {
    const password = () => {
      if (canChangePassword) setPasswordOpen(true);
    };
    const all = () => void logoutAll();
    window.addEventListener('rollbook:open-password', password);
    window.addEventListener('rollbook:logout-all', all);
    return () => {
      window.removeEventListener('rollbook:open-password', password);
      window.removeEventListener('rollbook:logout-all', all);
    };
  }, [legacy, canChangePassword]);

  const menu = Object.keys(zh).filter((key) => key !== 'search');
  const icons = [LayoutDashboard, Boxes, Network, ListTodo, History, Bot, Settings];
  const toggleQuickTheme = () => {
    const next: ThemeChoice = effectiveTheme === 'dark' ? 'light' : 'dark';
    changeTheme(next);
    window.dispatchEvent(new CustomEvent<ThemeChoice>('rollbook:theme-change', { detail: next }));
  };

  const navigation = (
    <>
      <div className="logo">
        <BrandMark size={36} />
        <div>
          <strong>Rollbook</strong>
          <small>{t('服务与资产清册')}</small>
        </div>
      </div>
      <nav id="nav" aria-label={i18n.language === 'en' ? 'Main navigation' : '主导航'}>
        {menu.map((key, index) => {
          const Icon = icons[index];
          return (
            <button
              key={key}
              type="button"
              data-view={key}
              onClick={() => nav(key)}
              aria-current={currentView === key ? 'page' : undefined}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{t(key)}</span>
              {key === 'pendingHub' && !!pendingCount.data && (
                <span className="nav-badge">{pendingCount.data}</span>
              )}
            </button>
          );
        })}
      </nav>
      <p className="http-mode-notice sidebar-http-notice" hidden={!httpRisk}>
        {t('当前为 HTTP 模式')}
      </p>
      <div className="sidebar-foot">
        <small id="build-version">{build}</small>
      </div>
    </>
  );

  return (
    <>
      <div id="login" className="login-wrap" hidden={!!session || authLoading || !configReady}>
        <header className="login-topbar">
          <div className="login-controls">
            <ThemeControl choice={theme} onChange={changeTheme} className="login-theme" />
            <select
              id="login-language"
              className="login-language"
              aria-label="Language / 语言"
              value={i18n.language}
              onChange={(event) => void setLanguage(event.target.value)}
            >
              <option value="zh-CN">中文</option>
              <option value="en">English</option>
            </select>
          </div>
        </header>
        <div className="login-main">
          <form id="login-form" className="login-card" onSubmit={login}>
            <BrandMark size={40} className="login-brand-mark" />
            <p className="eyebrow">ROLLBOOK / {t('清册')}</p>
            <h1>{t('登录清册')}</h1>
            <p className="muted login-subtitle">{t('用管理员账号查看服务与资产。')}</p>
            <p className="http-mode-notice" hidden={!httpRisk}>
              {t('当前为 HTTP 模式：口令和 Key 会在网络中明文传输，仅限可信内网使用。')}
            </p>
            {new URLSearchParams(location.search).has('auth_error') && (
              <p className="error" role="alert">
                {t(
                  (
                    {
                      unmatched: '邮箱未匹配，请先用本地账号登录并绑定飞书',
                      conflict: '飞书身份与邮箱归属冲突，请联系管理员',
                      disabled: '此飞书绑定已禁用',
                    } as Record<string, string>
                  )[new URLSearchParams(location.search).get('auth_error') || ''] ||
                    '外部登录失败，请重试或选择其他方式。'
                )}
              </p>
            )}
            {(loginMethods.local || loginMethods.ldap) && (
              <>
                {loginMethods.local && loginMethods.ldap && (
                  <div
                    className="login-methods"
                    role="group"
                    aria-label={i18n.language === 'en' ? 'Sign-in method' : '登录方式'}
                  >
                    <button
                      type="button"
                      aria-pressed={loginMethod === 'local'}
                      onClick={() => setLoginMethod('local')}
                    >
                      {i18n.language === 'en' ? 'Local' : '本地账号'}
                    </button>
                    <button
                      type="button"
                      aria-pressed={loginMethod === 'ldap'}
                      onClick={() => setLoginMethod('ldap')}
                    >
                      LDAP
                    </button>
                  </div>
                )}
                {!loginMethods.local && loginMethods.ldap && (
                  <p className="hint login-method-only">{t('使用 LDAP 账号登录')}</p>
                )}
                <label>
                  {t('账号')}
                  <input
                    name="login"
                    autoComplete="username"
                    required
                    aria-invalid={!!loginError}
                    aria-describedby={loginError ? 'login-error' : undefined}
                  />
                </label>
                <label>
                  {t('密码')}
                  <input
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    aria-invalid={!!loginError}
                    aria-describedby={loginError ? 'login-error' : undefined}
                  />
                </label>
                <button className="primary" type="submit" disabled={loginBusy} aria-busy={loginBusy}>
                  {loginBusy ? t('正在加载') : t('登录')}
                </button>
              </>
            )}
            {(loginMethods.oidc || loginMethods.feishu) && (
              <div className="login-external-section">
                {(loginMethods.local || loginMethods.ldap) && (
                  <div className="login-divider" role="separator">
                    <span>{t('或通过第三方登录')}</span>
                  </div>
                )}
                <div className="login-external-list">
                  {loginMethods.oidc && (
                    <a className="external-login" href="/api/auth/oidc/start">
                      <KeyRound size={16} aria-hidden="true" />
                      <span>{i18n.language === 'en' ? 'Sign in with OIDC' : '使用 OIDC 登录'}</span>
                    </a>
                  )}
                  {loginMethods.feishu && (
                    <a className="external-login" href="/api/auth/feishu/start">
                      <Send size={16} aria-hidden="true" />
                      <span>{i18n.language === 'en' ? 'Sign in with Feishu' : '使用飞书登录'}</span>
                    </a>
                  )}
                </div>
              </div>
            )}
            <p id="login-error" className="error" role="alert">
              {loginError}
            </p>
          </form>
          <footer id="login-build-version" className="login-version" aria-label="Rollbook version">
            {build}
          </footer>
        </div>
      </div>

      <a className="skip-link" href="#content" hidden={!session}>
        {i18n.language === 'en' ? 'Skip to main content' : '跳到主内容'}
      </a>
      <div id="app" className="shell" hidden={!session}>
        <aside className="sidebar">{navigation}</aside>
        <div className="main">
          <header className="topbar">
            <Dialog.Root open={mobile} onOpenChange={setMobile}>
              <Dialog.Trigger asChild>
                <Button variant="ghost" size="icon" className="mobile-menu" aria-label={t('打开菜单')}>
                  <Menu size={20} aria-hidden="true" />
                </Button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="mobile-overlay" />
                <Dialog.Content className="mobile-drawer">
                  <div className="mobile-drawer-head">
                    <div className="mobile-drawer-brand">
                      <BrandMark size={28} />
                      <Dialog.Title asChild>
                        <h2>Rollbook</h2>
                      </Dialog.Title>
                    </div>
                    <Dialog.Close asChild>
                      <Button variant="ghost" size="icon" aria-label={t('取消')}>
                        <X size={20} aria-hidden="true" />
                      </Button>
                    </Dialog.Close>
                  </div>
                  <nav aria-label={i18n.language === 'en' ? 'Main navigation' : '主导航'}>
                    {menu.map((key, index) => {
                      const Icon = icons[index];
                      return (
                        <button
                          key={key}
                          type="button"
                          data-view={key}
                          aria-current={currentView === key ? 'page' : undefined}
                          onClick={() => nav(key)}
                        >
                          <Icon size={18} aria-hidden="true" />
                          <span>{t(key)}</span>
                          {key === 'pendingHub' && !!pendingCount.data && (
                            <span className="nav-badge">{pendingCount.data}</span>
                          )}
                        </button>
                      );
                    })}
                  </nav>
                  <div className="mobile-drawer-foot">
                    <small id="mobile-build-version">{build}</small>
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>

            <span className="topbar-brand" aria-hidden="true">
              Rollbook
            </span>

            <button
              type="button"
              className="top-search"
              aria-label={t('search')}
              aria-haspopup="dialog"
              aria-expanded={paletteOpen}
              aria-keyshortcuts="Control+K Meta+K"
              onClick={(event) => openPalette(event.currentTarget)}
            >
              <Search size={16} aria-hidden="true" />
              <span className={'top-search-label' + (term ? ' has-term' : '')}>
                {term || t('搜索 IP、服务或命令…')}
              </span>
              <kbd className="search-kbd" aria-hidden="true">
                ⌘K
              </kbd>
            </button>

            <div className="top-controls">
              <button
                type="button"
                className="theme-toggle"
                aria-label={t('切换主题')}
                title={effectiveTheme === 'dark' ? t('切换到浅色') : t('切换到深色')}
                data-theme-choice={theme}
                data-effective-theme={effectiveTheme}
                onClick={toggleQuickTheme}
              >
                {effectiveTheme === 'dark' ? (
                  <Moon size={18} aria-hidden="true" />
                ) : (
                  <Sun size={18} aria-hidden="true" />
                )}
              </button>

              <DropdownMenu
                open={accountOpen}
                onOpenChange={setAccountOpen}
                className="account-menu"
                menuClassName="account-popover"
                triggerClassName="account-avatar"
                triggerLabel={t('账号操作') + ': ' + session}
                triggerTitle={session || undefined}
                triggerContent={
                  <span className="account-avatar-circle" aria-hidden="true">
                    {session?.slice(0, 1).toLocaleUpperCase() || '?'}
                  </span>
                }
              >
                <strong className="account-login">{session}</strong>

                <div className="account-pref-group">
                  <span className="account-pref-label">{t('外观主题')}</span>
                  <div className="account-segmented" role="group" aria-label={t('切换主题')}>
                    {(
                      [
                        ['light', '浅色', Sun],
                        ['dark', '深色', Moon],
                        ['system', '跟随系统', Monitor],
                      ] as const
                    ).map(([value, labelKey, Icon]) => (
                      <button
                        key={value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={theme === value}
                        onClick={() => {
                          changeTheme(value);
                          window.dispatchEvent(new CustomEvent<ThemeChoice>('rollbook:theme-change', { detail: value }));
                        }}
                      >
                        <Icon size={14} aria-hidden="true" />
                        <span>{t(labelKey)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="account-pref-group">
                  <span className="account-pref-label">{t('界面语言')}</span>
                  <div className="account-segmented" role="group" aria-label="Language / 语言">
                    {(
                      [
                        ['zh-CN', '中文'],
                        ['en', 'English'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={
                          value === 'en' ? i18n.language.startsWith('en') : !i18n.language.startsWith('en')
                        }
                        onClick={() => void setLanguage(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <DropdownMenuSeparator />

                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    setAccountOpen(false);
                    nav('personal');
                  }}
                >
                  {t('个人设置')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    setAccountOpen(false);
                    if (canChangePassword) setPasswordOpen(true);
                    else nav('personal');
                  }}
                >
                  {canChangePassword
                    ? t('改密码')
                    : t('此账号的密码由上游身份提供方管理，请在上游修改。')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => void logoutAll()}
                >
                  {t('退出所有设备')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item dropdown-item-danger"
                  onClick={() => void logout()}
                >
                  {t('退出登录')}
                </button>
              </DropdownMenu>

              {accountError && (
                <p className="account-error error" role="alert">
                  {accountError}
                </p>
              )}
            </div>

            <button
              type="button"
              id="mobile-search"
              className="mobile-search"
              aria-label={t('搜索')}
              aria-haspopup="dialog"
              aria-expanded={paletteOpen}
              aria-keyshortcuts="Control+K Meta+K"
              onClick={(event) => openPalette(event.currentTarget)}
            >
              <Search size={16} aria-hidden="true" />
              <span className={'mobile-search-label' + (term ? ' has-term' : '')}>
                {term || t('搜索 IP、服务…')}
              </span>
              <kbd className="search-kbd" aria-hidden="true">
                ⌘K
              </kbd>
            </button>
          </header>
          <main id="content" className="content" tabIndex={-1}>
            <div id="view-root" className="content-inner" />
          </main>
        </div>
      </div>

      {session && legacy && (
        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          api={legacy.api}
          effectiveTheme={effectiveTheme}
          onNavigate={nav}
          onOpenAsset={(id, type) => {
            void legacy.canLeaveSettings().then((ok) => {
              if (ok) legacy.openObject(id, type);
            });
          }}
          onOpenFullSearch={(queryText) => {
            setTerm(queryText);
            legacy.setSearchQuery(queryText);
            nav('search');
          }}
          onCreateAsset={() => {
            void legacy.canLeaveSettings().then((ok) => {
              if (ok) legacy.openNewAsset('host');
            });
          }}
          onToggleTheme={toggleQuickTheme}
          restoreFocusTarget={paletteRestoreTarget}
        />
      )}

      <Dialog.Root open={passwordOpen && canChangePassword} onOpenChange={setPasswordOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-backdrop" />
          <Dialog.Content className="modal radix-modal">
            <Dialog.Close className="modal-close" aria-label={i18n.language === 'en' ? 'Close' : '关闭'}>
              ×
            </Dialog.Close>
            <Dialog.Title asChild>
              <h2>{t('修改密码')}</h2>
            </Dialog.Title>
            <form onSubmit={changePassword}>
              <label>
                {t('当前密码')}
                <input type="password" name="old" required autoComplete="current-password" />
              </label>
              <label>
                {t('新密码')}
                <input type="password" name="next" required minLength={8} autoComplete="new-password" />
              </label>
              <p className="hint">
                {t('至少 8 个字符；大写、小写、数字、符号至少三类；不得包含用户名或使用常见弱口令；最多 72 字节。')}
              </p>
              {passwordError && (
                <p className="error" role="alert">
                  {passwordError}
                </p>
              )}
              <div className="modal-actions">
                <Button variant="outline" type="button" onClick={() => setPasswordOpen(false)}>
                  {t('取消')}
                </Button>
                <Button type="submit" loading={passwordBusy}>
                  {passwordBusy ? t('正在加载') : t('修改并重新登录')}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <AppOverlayHost />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
