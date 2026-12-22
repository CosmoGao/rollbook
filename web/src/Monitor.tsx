import React from 'react';
import {
  interfaces,
  Monitor,
  monitorLabel,
  monitorStates,
  monitorValue,
  monitorValues,
  planKeys,
  purchaseKeys,
  specKeys,
} from './monitor-fields';

type FormProps = {
  en: boolean;
  original?: Monitor;
  errors: Record<string, string>;
  clear: (key: string) => void;
};

export function MonitorForm({ en, original, errors, clear }: FormProps) {
  const values = monitorValues(original);
  const label = (key: string) => monitorLabel(key, en);
  const control = (key: string) => {
    const error = errors[key];
    const props = {
      id: 'asset-field-' + key,
      name: 'monitor-' + key,
      defaultValue: String(values[key] ?? ''),
      'aria-invalid': !!error,
      'aria-describedby': error ? 'asset-error-' + key : key === 'usb_c_watts' ? 'power-help' : undefined,
      onChange: () => clear(key),
    };
    const numeric = ['size_inches', 'refresh_hz', 'usb_c_watts', 'warranty_months'].includes(key);
    const whole = ['usb_c_watts', 'warranty_months'].includes(key);
    const date = ['date', 'warranty_until', 'replace_on'].includes(key);
    if (key === 'interfaces')
      return (
        <fieldset key={key} className="monitor-interfaces">
          <legend>{label(key)}</legend>
          {interfaces.map((port) => (
            <label key={port}>
              <input
                type="checkbox"
                name={props.name}
                value={port}
                defaultChecked={original?.interfaces?.includes(port)}
                onChange={() => clear('usb_c_watts')}
              />
              {port}
            </label>
          ))}
        </fieldset>
      );
    return (
      <label key={key}>
        {label(key)}
        {key === 'state' ? (
          <select {...props} defaultValue={original?.state || 'unknown'}>
            {monitorStates.map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...props}
            type={numeric ? 'number' : date ? 'date' : 'text'}
            inputMode={key === 'amount' ? 'decimal' : undefined}
            min={numeric ? 0 : undefined}
            max={key === 'warranty_months' ? 1200 : undefined}
            step={numeric ? (whole ? 1 : 'any') : undefined}
            placeholder={key === 'resolution' ? '3840 × 2160' : key === 'currency' ? 'CNY' : undefined}
          />
        )}
        {error && (
          <span className="field-error" id={'asset-error-' + key} role="alert">
            {error}
          </span>
        )}
      </label>
    );
  };
  return (
    <>
      <fieldset className="form-section monitor-form">
        <legend>{label('monitor')}</legend>
        <div className="parts-grid">{specKeys.map(control)}</div>
        <p className="muted" id="power-help">
          {en
            ? 'Leave unknown power blank. Enter 0 for a port that supplies no power.'
            : '供电功率未知请留空，确认不供电时填 0。'}
        </p>
      </fieldset>
      <fieldset className="form-section monitor-form">
        <legend>{en ? 'Purchase, warranty and replacement' : '采购、保修与更换'}</legend>
        <div className="parts-grid">{[...purchaseKeys, ...planKeys].map(control)}</div>
        <p className="muted">
          {en
            ? 'Explicit expiry takes priority over the purchase date plus warranty term.'
            : '优先使用明确截止日，留空时按采购日期和保修期推算。'}
        </p>
      </fieldset>
    </>
  );
}

export function MonitorRows({
  monitor,
  expires,
  en,
  plan,
}: {
  monitor: Monitor;
  expires?: string;
  en: boolean;
  plan?: boolean;
}) {
  const values = monitorValues(monitor);
  values.expires = expires
    ? expires +
      (monitor.warranty_until ? (en ? ' (explicit)' : '（明确）') : en ? ' (calculated)' : '（推算）')
    : monitorLabel('unknown', en);
  const keys = plan
    ? [...purchaseKeys, 'warranty_months', 'expires', 'replace_on', 'replace_reason']
    : specKeys;
  return (
    <>
      {keys.map((key) => (
        <div className="kv" key={key}>
          <span>{monitorLabel(key, en)}</span>
          <span className="field-value">{monitorValue(key, values[key], en)}</span>
        </div>
      ))}
    </>
  );
}

export type Filters = Record<string, string>;
type FilterProps = {
  en: boolean;
  locations: { id: string; name: string }[];
  resolutions: string[];
  filters: Filters;
  badPower: boolean;
  setFilters: (filters: Filters) => void;
};

export function MonitorFilters({ en, locations, resolutions, filters, badPower, setFilters }: FilterProps) {
  const input = (key: string, label: string) => ({
    'aria-label': label,
    value: filters[key] || '',
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const next = { ...filters, [key]: event.target.value };
      if (!next[key]) delete next[key];
      setFilters(next);
    },
  });
  return (
    <div className="monitor-filters">
      <select {...input('location_id', en ? 'Location' : '具体位置')}>
        <option value="">{en ? 'All locations' : '全部位置'}</option>
        {locations.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      <select {...input('state', en ? 'Usage' : '使用状态')}>
        <option value="">{en ? 'Any usage' : '全部使用状态'}</option>
        {monitorStates.map((v) => (
          <option key={v} value={v}>
            {monitorLabel(v, en)}
          </option>
        ))}
      </select>
      <select {...input('resolution', en ? 'Resolution' : '分辨率')}>
        <option value="">{en ? 'Any resolution' : '全部分辨率'}</option>
        {[...new Set(['3840x2160', ...resolutions])].map((v) => (
          <option key={v} value={v}>
            {v === '3840x2160' ? '4K UHD' : v.replace('x', '×')}
          </option>
        ))}
      </select>
      <select {...input('interface', en ? 'Interface' : '接口')}>
        <option value="">{en ? 'Any interface' : '全部接口'}</option>
        {interfaces.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
      <label>
        {en ? 'Min. USB-C power (W)' : 'USB-C 最低供电（W）'}
        <input
          type="number"
          min="0"
          step="1"
          aria-invalid={badPower}
          aria-describedby={badPower ? 'power-filter-error' : undefined}
          {...input('min_usb_c_watts', en ? 'Min. USB-C power (W)' : 'USB-C 最低供电（W）')}
        />
      </label>
    </div>
  );
}
