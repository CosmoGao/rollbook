import { partLabel } from './part-fields';

export const monitorStates = ['unknown', 'in_use', 'idle', 'repair', 'retired'];
export const interfaces = [
  'HDMI',
  'DisplayPort',
  'Mini DisplayPort',
  'USB-C',
  'Thunderbolt',
  'DVI',
  'VGA',
  'Mini HDMI',
  'Micro HDMI',
  'USB-A',
];
export const specKeys = [
  'state',
  'brand',
  'size_inches',
  'resolution',
  'refresh_hz',
  'interfaces',
  'usb_c_watts',
];
export const purchaseKeys = ['date', 'amount', 'currency'];
export const planKeys = ['warranty_months', 'warranty_until', 'replace_on', 'replace_reason'];
const labels: Record<string, [string, string]> = {
  monitor: ['显示器参数', 'Monitor specifications'],
  state: ['使用状态', 'Usage'],
  unknown: ['未知', 'Unknown'],
  in_use: ['使用中', 'In use'],
  brand: ['厂商', 'Manufacturer'],
  size_inches: ['尺寸（英寸）', 'Size (inches)'],
  resolution: ['分辨率（像素）', 'Resolution (pixels)'],
  refresh_hz: ['刷新率（Hz）', 'Refresh rate (Hz)'],
  interfaces: ['接口', 'Interfaces'],
  usb_c_watts: ['USB-C 供电（W）', 'USB-C power (W)'],
};
export const monitorLabel = (key: string, en: boolean) => labels[key]?.[en ? 1 : 0] || partLabel(key, en);

export type Monitor = {
  state: string;
  brand?: string;
  size_inches?: number;
  resolution?: string;
  refresh_hz?: number;
  interfaces?: string[];
  usb_c_watts?: number;
  purchase?: { date?: string; amount?: string; currency?: string };
  warranty_months?: number;
  warranty_until?: string;
  replace_on?: string;
  replace_reason?: string;
};

export function deviceStatus(m: Monitor | undefined, status: string, label: string, en: boolean) {
  return m && status === '在用' ? { status: m.state, label: monitorLabel(m.state, en) } : { status, label };
}

export function monitorSummary(m: Monitor, en: boolean) {
  return (
    [
      m.size_inches != null && m.size_inches + '″',
      m.resolution?.replace('x', ' × '),
      m.refresh_hz != null && m.refresh_hz + ' Hz',
      m.interfaces?.filter((port) => port !== 'USB-C').join(' / '),
      (m.interfaces?.includes('USB-C') || m.usb_c_watts != null) &&
        'USB-C ' + (m.usb_c_watts == null ? (en ? 'power unknown' : '功率未知') : m.usb_c_watts + ' W'),
    ]
      .filter(Boolean)
      .join(' · ') || '—'
  );
}

export function monitorValues(m?: Partial<Monitor>): Record<string, unknown> {
  return { ...m, ...m?.purchase };
}

export function monitorValue(key: string, value: unknown, en: boolean) {
  if (value == null || value === '') return key === 'usb_c_watts' ? monitorLabel('unknown', en) : '—';
  if (key === 'state') return monitorLabel(String(value), en);
  if (Array.isArray(value)) return value.join(' / ') || '—';
  if (key === 'resolution') return String(value).replace('x', ' × ');
  return String(value);
}

export function monitorPayload(data: FormData) {
  const read = (key: string) => String(data.get('monitor-' + key) ?? '').trim();
  const fields: Record<string, unknown> = {};
  for (const key of [...specKeys, ...planKeys]) {
    const value = read(key);
    if (key === 'interfaces') fields.interfaces = data.getAll('monitor-interfaces');
    else if (value) {
      if (key === 'resolution')
        fields[key] = /^4k$/i.test(value) ? '3840x2160' : value.replace(/\s*[×Xx]\s*/, 'x');
      else
        fields[key] = ['size_inches', 'refresh_hz', 'usb_c_watts', 'warranty_months'].includes(key)
          ? Number(value)
          : value;
    }
  }
  fields.purchase = Object.fromEntries(purchaseKeys.filter(read).map((key) => [key, read(key)]));
  return fields;
}
