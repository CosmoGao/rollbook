import * as React from 'react';
import { clsx } from 'clsx';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'selected';

const STATUS_TONE_MAP: Record<string, BadgeTone> = {
  // 语义绿：在用 / 已启用 / 已绑定 / 已配置
  在用: 'success',
  active: 'success',
  已启用: 'success',
  启用: 'success',
  enabled: 'success',
  已绑定飞书: 'success',
  'feishu connected': 'success',
  已配置: 'success',
  configured: 'success',
  成功: 'success',
  success: 'success',
  正常: 'success',
  approved: 'success',

  // 中性灰：停用 / 已关闭 / 未配置 / 尚未绑定
  停用: 'neutral',
  inactive: 'neutral',
  已关闭: 'neutral',
  关闭: 'neutral',
  disabled: 'neutral',
  未配置: 'neutral',
  'not configured': 'neutral',
  尚未绑定飞书: 'neutral',
  'feishu not connected': 'neutral',
  local: 'neutral',
  external: 'neutral',
  mixed: 'neutral',
  本地账号: 'neutral',
  'local account': 'neutral',
  外部账号: 'neutral',
  'external account': 'neutral',
  混合账号: 'neutral',
  'mixed account': 'neutral',

  // 语义琥珀：待确认 / 可更新 / 计划中 / 待核实 / 有新版本
  待确认: 'warning',
  'pending review': 'warning',
  review: 'warning',
  可更新: 'warning',
  update: 'warning',
  计划中: 'warning',
  planned: 'warning',
  待核实: 'warning',
  'needs verification': 'warning',
  verify: 'warning',
  有新版本: 'warning',
  'new versions': 'warning',
  pending: 'warning',
  未保存: 'warning',
  unsaved: 'warning',

  // 语义红：冲突 / 异常 / 已吊销 / 失败
  冲突: 'danger',
  conflict: 'danger',
  异常: 'danger',
  error: 'danger',
  已吊销: 'danger',
  revoked: 'danger',
  失败: 'danger',
  failed: 'danger',
  rejected: 'danger',
};

export function resolveStatusTone(status: string): BadgeTone {
  const key = status.trim().toLowerCase();
  return STATUS_TONE_MAP[status.trim()] ?? STATUS_TONE_MAP[key] ?? 'neutral';
}

export type BadgeProps = React.ComponentProps<'span'> & {
  tone?: BadgeTone;
  dot?: boolean;
};

export function Badge({
  tone = 'neutral',
  dot = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={clsx('ui-badge', `ui-badge-${tone}`, dot && 'ui-badge-has-dot', className)}
      {...props}
    >
      {dot && <span className="ui-badge-dot" aria-hidden="true" />}
      <span>{children}</span>
    </span>
  );
}

export type StatusBadgeProps = Omit<React.ComponentProps<'span'>, 'children'> & {
  status: string;
  label?: string;
  tone?: BadgeTone;
  dot?: boolean;
};

export function StatusBadge({
  status,
  label,
  tone,
  dot = true,
  className,
  ...props
}: StatusBadgeProps) {
  const resolved = tone ?? resolveStatusTone(status);
  return (
    <Badge
      tone={resolved}
      dot={dot}
      className={clsx('status-badge', className)}
      data-tone={resolved}
      {...props}
    >
      {label ?? status}
    </Badge>
  );
}
