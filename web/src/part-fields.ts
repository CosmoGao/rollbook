export const categories = ['hdd', 'ssd', 'memory', 'psu', 'motherboard', 'cpu', 'other'];
export const states = ['idle', 'repair', 'retired'];
export const specs: Record<string, string[]> = {
  hdd: ['capacity_gb', 'size', 'interface', 'protocol'],
  ssd: ['capacity_gb', 'size', 'interface', 'protocol'],
  memory: ['capacity_gb', 'generation', 'speed_mts', 'form', 'ecc', 'buffer'],
  psu: ['watts', 'form', 'connectors', 'redundant'],
  motherboard: ['form', 'chipset', 'socket', 'memory_type', 'memory_slots', 'm2', 'sata'],
  cpu: ['socket', 'cores', 'threads', 'power'],
  other: ['description'],
};

const labels: Record<string, [string, string]> = {
  rev: ['修订版本', 'Revision'],
  purchase_id: ['采购编号', 'Purchase ID'],
  expires: ['保修截止', 'Warranty ends'],
  hdd: ['机械硬盘 HDD', 'HDD'],
  ssd: ['固态硬盘 SSD', 'SSD'],
  memory: ['内存', 'Memory'],
  psu: ['电源', 'Power supply'],
  motherboard: ['主板', 'Motherboard'],
  cpu: ['CPU', 'CPU'],
  other: ['其他配件', 'Other part'],
  installed: ['已装机', 'Installed'],
  idle: ['闲置', 'Idle'],
  repair: ['送修', 'In repair'],
  retired: ['退役', 'Retired'],
  category: ['类别', 'Category'],
  state: ['实物状态', 'Condition'],
  brand: ['品牌', 'Brand'],
  model: ['型号', 'Model'],
  storage: ['存放位置', 'Storage location'],
  serial: ['序列号', 'Serial number'],
  quantity: ['同一笔采购的件数', 'Units in purchase'],
  date: ['采购日期', 'Purchase date'],
  amount: ['实付总额', 'Total paid'],
  currency: ['币种', 'Currency'],
  warranty_months: ['保修期（月）', 'Warranty (months)'],
  warranty_until: ['明确截止日', 'Explicit expiry'],
  replace_on: ['计划更换日期', 'Planned replacement'],
  replace_reason: ['更换原因', 'Replacement reason'],
  reason: ['操作原因', 'Reason for change'],
  capacity_gb: ['单件容量 (GB)', 'Capacity per unit (GB)'],
  size: ['尺寸', 'Size'],
  interface: ['接口', 'Interface'],
  protocol: ['协议', 'Protocol'],
  generation: ['代际', 'Generation'],
  speed_mts: ['速率 (MT/s)', 'Speed (MT/s)'],
  form: ['外形规格', 'Form factor'],
  ecc: ['ECC', 'ECC'],
  buffer: ['缓冲类型', 'Buffering'],
  watts: ['额定功率 (W)', 'Rated power (W)'],
  connectors: ['供电接口', 'Power connectors'],
  redundant: ['冗余', 'Redundant'],
  chipset: ['芯片组', 'Chipset'],
  socket: ['CPU 插座', 'CPU socket'],
  memory_type: ['内存类型', 'Memory type'],
  memory_slots: ['内存槽数', 'Memory slots'],
  m2: ['M.2 数量', 'M.2 slots'],
  sata: ['SATA 数量', 'SATA ports'],
  cores: ['核心数', 'Cores'],
  threads: ['线程数', 'Threads'],
  power: ['功耗规格', 'Power specification'],
  description: ['规格说明', 'Specifications'],
  yes: ['是', 'Yes'],
  no: ['否', 'No'],
};

export const partLabel = (key: string, en: boolean) => labels[key]?.[en ? 1 : 0] || key;
export function partValue(key: string, value: unknown, en: boolean) {
  if (value == null || value === '') return '—';
  return ['category', 'state', 'ecc', 'redundant'].includes(key)
    ? partLabel(String(value), en)
    : String(value);
}
