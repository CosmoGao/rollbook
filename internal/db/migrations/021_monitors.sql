-- 只扩展类别，不根据名称、标签或型号猜测旧设备的用途。
CREATE TABLE hosts_v21 (
 id TEXT PRIMARY KEY REFERENCES objects(id) ON DELETE RESTRICT,
 kind TEXT NOT NULL CHECK(kind IN ('物理机','NAS','虚拟机','LXC','容器','网络设备','智能电视','游戏机','机顶盒与播放器','音箱与音频设备','摄像头与门铃','打印与扫描设备','智能家居中枢与网关','家电','传感器与控制器','其他设备','显示器')),
 net_role TEXT CHECK(net_role IN ('光猫','主路由','旁路由','交换机','AP')),
 uplink_id TEXT REFERENCES uplinks(id) ON DELETE RESTRICT,
 parent_host_id TEXT REFERENCES hosts(id) ON DELETE RESTRICT,
 location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
 model TEXT, os TEXT, os_version TEXT,
 resources_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(resources_json)), mgmt_url TEXT,
 CHECK(kind <> '显示器' OR parent_host_id IS NULL)
);
INSERT INTO hosts_v21(id,kind,net_role,uplink_id,parent_host_id,location_id,model,os,os_version,resources_json,mgmt_url)
 SELECT id,kind,net_role,uplink_id,parent_host_id,location_id,model,os,os_version,resources_json,mgmt_url FROM hosts;
DROP TABLE hosts;
ALTER TABLE hosts_v21 RENAME TO hosts;
CREATE INDEX hosts_location ON hosts(location_id);
CREATE INDEX hosts_parent ON hosts(parent_host_id);

-- 单屏的规格、采购和更换计划与设备共用编号和修订版本。
CREATE TABLE monitors (
 id TEXT PRIMARY KEY NOT NULL REFERENCES hosts(id) ON DELETE RESTRICT,
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object')
) STRICT;
