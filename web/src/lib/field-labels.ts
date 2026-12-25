// 全站统一的资产字段、对象类型与审计操作中英词典，消除页面间翻译割裂与裸露列名。

const FIELD_LABELS: Record<string, [string, string]> = {
  // 基础对象与审计字段
  id: ['对象 ID', 'ID'],
  object: ['整个对象', 'Object'],
  type: ['类型', 'Type'],
  name: ['名称', 'Name'],
  rev: ['修订版本', 'Revision'],
  status: ['状态', 'Status'],
  source: ['来源', 'Source'],
  confidence: ['可信度', 'Confidence'],
  created_at: ['创建时间', 'Created at'],
  created_by: ['创建人', 'Created by'],
  updated_at: ['更新时间', 'Updated at'],
  updated_by: ['更新人', 'Updated by'],
  verified_at: ['最近核实时间', 'Last verified at'],
  verified_by: ['核实人', 'Verified by'],
  site_id: ['所属站点 ID', 'Site ID'],
  site_name: ['所属站点', 'Site'],
  host_name: ['宿主名称', 'Host'],
  primary_ip: ['主 IP', 'Primary IP'],
  aliases: ['别名', 'Aliases'],
  tags: ['标签', 'Tags'],

  // 通用与业务字段
  kind: ['类别', 'Kind'],
  parent_id: ['上级位置', 'Parent location'],
  location_id: ['位置', 'Location'],
  parent_host_id: ['上级主机', 'Parent host'],
  host_id: ['承载设备/实例', 'Hosting device or instance'],
  service_id: ['服务', 'Service'],
  network_id: ['网段', 'Network'],
  address: ['地址', 'Address'],
  model: ['型号', 'Model'],
  os: ['操作系统', 'Operating system'],
  os_version: ['系统版本', 'OS version'],
  owner: ['负责人', 'Owner'],
  deploy_method: ['部署方式', 'Deployment'],
  url: ['访问 URL', 'Access URL'],
  description: ['描述', 'Description'],
  city: ['城市', 'City'],
  region: ['区域', 'Region'],
  timezone: ['时区', 'Time zone'],
  interface: ['网卡', 'Interface'],
  mac: ['MAC 地址', 'MAC address'],
  assign: ['分配方式', 'Assignment'],
  protocol: ['协议', 'Protocol'],
  purpose: ['用途', 'Purpose'],
  note: ['备注', 'Note'],
  port: ['端口', 'Port'],
  bind: ['监听地址', 'Bind address'],
  net_role: ['网络角色', 'Network role'],
  uplink_id: ['网络接入', 'Uplink'],
  router_id: ['路由器', 'Router'],
  cidr: ['CIDR', 'CIDR'],
  gateway: ['网关', 'Gateway'],
  vlan_id: ['VLAN', 'VLAN'],
  dhcp_range: ['DHCP 范围', 'DHCP range'],
  config_path: ['配置路径', 'Config path'],
  docs_url: ['文档 URL', 'Documentation URL'],
  mgmt_url: ['管理 URL', 'Management URL'],
  isp: ['运营商', 'ISP'],
  bandwidth: ['带宽', 'Bandwidth'],
  public_ipv4: ['公网 IPv4', 'Public IPv4'],
  public_ipv4_addr: ['公网 IPv4 地址', 'Public IPv4 address'],
  public_ipv6: ['公网 IPv6', 'Public IPv6'],
  ddns: ['动态域名', 'Dynamic DNS'],
  edge_device_id: ['边缘设备', 'Edge device'],
  account_ref: ['账号引用', 'Account reference'],
  resources_json: ['资源配置 JSON', 'Resources JSON'],
  upstream_json: ['上游配置 JSON', 'Upstream JSON'],
  inbound_ports_json: ['入站端口 JSON', 'Inbound ports JSON'],
  via_json: ['经由服务', 'Via services'],
  auth: ['认证方式', 'Authentication'],
  exposure: ['暴露范围', 'Exposure'],
  nav_card_json: ['导航卡片 JSON', 'Navigation card JSON'],
  from_id: ['来源对象', 'From'],
  to_id: ['目标对象', 'Target'],
  target_id: ['目标对象', 'Target'],
  current_version: ['当前版本', 'Current version'],
  latest_version: ['最新版本', 'Latest version'],
  current_source: ['当前版本来源', 'Current version source'],
  latest_source: ['最新版本来源', 'Latest version source'],
  latest_url: ['最新版本 URL', 'Latest version URL'],
  version_state: ['版本状态', 'Version state'],
  eol_date: ['终止支持日期', 'End of life'],
  pinned: ['锁定版本', 'Pinned'],
  pinned_reason: ['锁定原因', 'Pin reason'],
  checked_at: ['检查时间', 'Checked at'],
  vault: ['凭据库', 'Vault'],
  item_ref: ['条目引用', 'Item reference'],
  body_md: ['内容', 'Content'],
  author: ['作者', 'Author'],
  scope: ['范围', 'Scope'],
  project: ['项目', 'Project'],
  key: ['键', 'Key'],
  expires_at: ['到期时间', 'Expires at'],
  宿主: ['宿主', 'Host'],
  宿主IP: ['宿主 IP', 'Host IP'],
};

const TYPE_LABELS: Record<string, [string, string]> = {
  location: ['站点', 'Site'],
  uplink: ['网络接入', 'Uplink'],
  part: ['硬件配件', 'Hardware part'],
  host: ['设备与主机', 'Device or host'],
  network: ['网段', 'Network'],
  ip: ['IP 地址', 'IP address'],
  service: ['服务', 'Service'],
  port: ['端口', 'Port'],
  endpoint: ['访问入口', 'Endpoint'],
  dependency: ['依赖', 'Dependency'],
  version: ['版本', 'Version'],
  credential: ['凭据引用', 'Credential reference'],
  note: ['笔记', 'Note'],
  change: ['变更', 'Change'],
  context: ['共享上下文', 'Shared context'],
  api_key: ['API Key', 'API Key'],
};

const ACTION_LABELS: Record<string, [string, string]> = {
  change_plan: ['季度计划', 'Quarterly plan'],
  move_parts: ['配件流转', 'Move parts'],
  save_part: ['登记或更新配件', 'Save part'],
  create: ['新建', 'Create'],
  update: ['修改', 'Update'],
  delete: ['删除', 'Delete'],
  verify: ['核实', 'Verify'],
  mark_verified: ['标记核实', 'Verified'],
  verify_evidence: ['Agent 证据核实', 'Agent evidence check'],
  offline: ['停用', 'Deactivate'],
  host_offline: ['停用主机', 'Host deactivated'],
  restore: ['恢复', 'Restore'],
  host_restore: ['恢复主机', 'Host restored'],
  approve: ['批准', 'Approve'],
  reject: ['驳回', 'Reject'],
  import: ['导入', 'Import'],
  note: ['添加笔记', 'Add note'],
  record_note: ['添加笔记', 'Note added'],
  put_context: ['更新上下文', 'Update context'],
  revoke_key: ['吊销 Key', 'Key revoked'],
  propose: ['提议变更', 'Propose'],
};

export function fieldLabel(key: string, en = false): string {
  const normalized = key.startsWith('fields.') ? key.slice('fields.'.length) : key;
  const entry = FIELD_LABELS[normalized];
  if (entry) return entry[en ? 1 : 0];
  return normalized.replace(/_json$/, '').replaceAll('_', ' ');
}

export function typeLabel(type: string, en = false): string {
  const entry = TYPE_LABELS[type];
  if (entry) return entry[en ? 1 : 0];
  return type;
}

export function actionLabel(action: string, en = false): string {
  const entry = ACTION_LABELS[action];
  if (entry) return entry[en ? 1 : 0];
  return action;
}

export function actionTone(action: string): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  switch (action) {
    case 'create':
    case 'approve':
    case 'restore':
    case 'host_restore':
    case 'verify':
    case 'mark_verified':
    case 'verify_evidence':
      return 'success';
    case 'delete':
    case 'reject':
    case 'offline':
    case 'host_offline':
    case 'revoke_key':
      return 'danger';
    case 'propose':
      return 'warning';
    case 'update':
    case 'import':
    case 'note':
    case 'record_note':
    case 'put_context':
      return 'info';
    default:
      return 'neutral';
  }
}
