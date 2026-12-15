import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './components/ui/button';
import { StatusBadge } from './components/ui/badge';
import { openConfirm } from './components/ui/dialog-service';
import { formatDateTime } from './lib/format';

type API = <T>(path: string, options?: RequestInit) => Promise<T>;
type FileItem = { name: string; kind: string; created_at: string; size: number };
type ImportItem = {
  id: string;
  kind: string;
  proposer: string;
  created_at: string;
  state: string;
  preview: Record<string, any>;
};

let draftFields = { yaml: false, csv: false, mode: false, csvType: false };
export function backupHasDraft() {
  return Object.values(draftFields).some(Boolean);
}
function setDraftField(key: keyof typeof draftFields, value: boolean) {
  draftFields[key] = value;
  window.dispatchEvent(new Event('rollbook:settings-drafts'));
}

export function Backup({ api, onRestored }: { api: API; onRestored: () => void }) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const tx = (zh: string, english: string) => (en ? english : zh);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [imports, setImports] = useState<ImportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [noticePreview, setNoticePreview] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState('merge');
  const [csvType, setCsvType] = useState('host');
  const [yamlFileName, setYamlFileName] = useState('');
  const [csvFileName, setCsvFileName] = useState('');

  React.useEffect(() => {
    return () => {
      draftFields = { yaml: false, csv: false, mode: false, csvType: false };
    };
  }, []);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [nextFiles, nextImports] = await Promise.all([
        api<FileItem[]>('/api/backup/files'),
        api<ImportItem[]>('/api/backup/imports'),
      ]);
      setFiles(nextFiles);
      setImports(nextImports);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    void load();
  }, []);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    setNoticePreview(null);
    try {
      await task();
      await load();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  };

  const restoreFile = async (file: FileItem) => {
    const confirmed = await openConfirm({
      title: tx('提交备份供审批恢复', 'Submit backup for restore approval'),
      target: file.name,
      description: tx('提交这份备份供审批恢复？', 'Submit this backup for restore approval?'),
      confirmLabel: tx('提交审批', 'Submit for approval'),
      cancelLabel: tx('取消', 'Cancel'),
      destructive: true,
    });
    if (!confirmed) return;
    await run(async () => {
      const item = await api<{ id: string }>(
        '/api/backup/files/' + encodeURIComponent(file.name) + '/restore',
        { method: 'POST' }
      );
      setNotice(tx('已提交待审批：', 'Submitted for approval: ') + item.id);
    });
  };

  const submitYaml = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('file');
    if (!(file instanceof File)) return;
    void run(async () => {
      let data = await file.text();
      if (mode === 'merge' && !/^kind:\s*merge\s*$/m.test(data)) {
        if (/^kind:\s*\w+\s*$/m.test(data)) {
          throw Error(
            tx(
              '请选择与 YAML kind 一致的导入方式；旧备份请选择恢复',
              'Choose the mode matching YAML kind; use restore for older backups'
            )
          );
        }
        data = 'kind: merge\n' + data;
      }
      if (mode !== 'merge' && !new RegExp('^kind:\\s*' + mode + '\\s*$', 'm').test(data)) {
        throw Error(tx('YAML kind 与所选恢复方式不一致', 'YAML kind does not match the selected mode'));
      }
      const item = await api<{ preview: unknown }>('/api/backup/import', {
        method: 'POST',
        body: data,
        headers: { 'Content-Type': 'application/yaml' },
      });
      setNotice(tx('已提交待审批。', 'Submitted for approval.'));
      setNoticePreview(item.preview);
      setYamlFileName('');
      form.reset();
      draftFields = { yaml: false, csv: false, mode: false, csvType: false };
      window.dispatchEvent(new Event('rollbook:settings-drafts'));
    });
  };

  const submitCsv = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('file');
    if (!(file instanceof File)) return;
    void run(async () => {
      const item = await api<{ preview: unknown }>('/api/backup/csv/import?type=' + csvType, {
        method: 'POST',
        body: await file.arrayBuffer(),
        headers: { 'Content-Type': 'text/csv' },
      });
      setNotice(tx('已提交待审批。', 'Submitted for approval.'));
      setNoticePreview(item.preview);
      setCsvFileName('');
      form.reset();
      draftFields = { yaml: false, csv: false, mode: false, csvType: false };
      window.dispatchEvent(new Event('rollbook:settings-drafts'));
    });
  };

  const decide = async (item: ImportItem, action: 'approve' | 'reject') => {
    if (action === 'approve' && item.kind !== 'merge' && backupHasDraft()) {
      const discard = await openConfirm({
        title: tx('放弃未保存更改？', 'Discard unsaved changes?'),
        description: tx('未保存的更改将丢失。确定继续吗？', 'Discard unsaved changes and continue?'),
        confirmLabel: tx('继续', 'Continue'),
        cancelLabel: tx('取消', 'Cancel'),
        destructive: true,
      });
      if (!discard) return;
    }
    if (action === 'approve') {
      const confirmed = await openConfirm({
        title:
          item.kind === 'merge'
            ? tx('批准合并导入', 'Approve merge import')
            : tx('批准整库恢复', 'Approve database restore'),
        description:
          item.kind === 'merge'
            ? tx(
                '确认合并这些对象？审批时将重新校验 rev 和关联关系。',
                'Merge these assets? Revisions and references will be rechecked.'
              )
            : tx(
                '确认整库恢复？恢复前会保存当前库备份，所有登录会话将失效。若数据有变化，系统会要求重新提交预览。',
                'Restore the database? A backup will be saved and all sessions will expire.'
              ),
        confirmLabel: item.kind === 'merge' ? tx('批准合并', 'Approve merge') : tx('批准恢复', 'Approve restore'),
        cancelLabel: tx('取消', 'Cancel'),
        destructive: true,
      });
      if (!confirmed) return;
    }
    await run(async () => {
      await api('/api/backup/imports/' + encodeURIComponent(item.id) + '/' + action, { method: 'POST' });
      if (action === 'approve' && item.kind !== 'merge') onRestored();
    });
  };

  return (
    <>
      <p className="muted">
        {tx(
          '清册导出用于迁移资产；完整备份含账号和 Key 哈希，仅网页用户可下载。恢复会清除所有登录会话。',
          'Catalog exports support migration. Full backups contain account and key hashes. Restore invalidates all sessions.'
        )}
      </p>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
          {!!noticePreview && <PreviewSummary preview={noticePreview} en={en} />}
        </div>
      )}
      {loading && <div className="notice">{tx('正在加载…', 'Loading…')}</div>}
      <section className="section">
        <h3>{tx('导出', 'Export')}</h3>
        <div className="controls">
          <Button asChild variant="outline">
            <a href="/api/backup/export?kind=catalog" download="rollbook-catalog.yaml">
              {tx('下载清册 YAML', 'Download catalog YAML')}
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href="/api/backup/export?kind=full" download="rollbook-full.yaml">
              {tx('下载完整备份 YAML', 'Download full backup YAML')}
            </a>
          </Button>
        </div>
      </section>
      <section className="section">
        <h3>{tx('服务器备份', 'Server backups')}</h3>
        {!loading && !files.length && <div className="empty">{tx('暂无记录', 'No records yet')}</div>}
        {files.map((file) => (
          <div className="row" key={file.name}>
            <div className="row-main">
              <strong>{file.kind === 'daily' ? tx('日备份', 'Daily backup') : tx('周备份', 'Weekly backup')}</strong>
              <small>
                <time dateTime={file.created_at} title={file.created_at} className="mono">
                  {formatDateTime(file.created_at, en)}
                </time>{' '}
                · <span className="mono">{(file.size / 1024).toFixed(1)} KiB</span>
              </small>
            </div>
            <div className="controls">
              <Button asChild variant="outline">
                <a href={'/api/backup/files/' + encodeURIComponent(file.name) + '/download'} download={file.name}>
                  {tx('下载', 'Download')}
                </a>
              </Button>
              <Button variant="destructive" disabled={busy} onClick={() => void restoreFile(file)}>
                {tx('选择恢复', 'Select restore')}
              </Button>
            </div>
          </div>
        ))}
      </section>
      <section className="section">
        <h3>{tx('提交待确认导入', 'Submit import for review')}</h3>
        <form className="settings-import-form" onSubmit={submitYaml}>
          <label>
            <span>{tx('导入方式', 'Import mode')}</span>
            <select
              value={mode}
              onChange={(event) => {
                setMode(event.target.value);
                setDraftField('mode', event.target.value !== 'merge');
              }}
            >
              <option value="merge">
                {tx(
                  '合并导入：只新增或更新，保留其他资产和历史',
                  'Merge: add or update, preserving other assets and history'
                )}
              </option>
              <option value="catalog">
                {tx('清册恢复：替换当前清册', 'Catalog restore: replace the catalog')}
              </option>
              <option value="full">
                {tx('完整恢复：替换清册、账号与 Key', 'Full restore: replace catalog, accounts and keys')}
              </option>
            </select>
          </label>
          <label className="form-field">
            <span>{tx('YAML 文件', 'YAML file')}</span>
            <span className="file-picker">
              <input
                className="file-picker-input"
                type="file"
                name="file"
                accept=".yaml,.yml,text/yaml"
                onChange={(event) => {
                  const picked = event.target.files?.[0];
                  setYamlFileName(picked?.name || '');
                  setDraftField('yaml', !!picked);
                }}
                required
              />
              <span className="file-picker-trigger" aria-hidden="true">
                {tx('选择文件', 'Choose file')}
              </span>
              <span className={'file-picker-name' + (yamlFileName ? ' has-file' : '')} aria-hidden="true">
                {yamlFileName || tx('未选择文件', 'No file selected')}
              </span>
            </span>
          </label>
          <div className="form-actions">
            <Button type="submit" disabled={busy}>
              {tx('校验并提交', 'Validate and submit')}
            </Button>
          </div>
        </form>
      </section>
      <section className="section">
        <h3>{tx('CSV 合并导入', 'CSV merge import')}</h3>
        <form className="settings-import-form" onSubmit={submitCsv}>
          <label>
            <span>{tx('对象类型', 'Object type')}</span>
            <select
              value={csvType}
              onChange={(event) => {
                setCsvType(event.target.value);
                setDraftField('csvType', event.target.value !== 'host');
              }}
            >
              {[
                ['host', '主机', 'Host'],
                ['network', '网段', 'Network'],
                ['ip', 'IP', 'IP'],
                ['service', '服务', 'Service'],
              ].map(([value, zh, english]) => (
                <option key={value} value={value}>
                  {tx(zh, english)}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>{tx('CSV 文件', 'CSV file')}</span>
            <span className="file-picker">
              <input
                className="file-picker-input"
                type="file"
                name="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const picked = event.target.files?.[0];
                  setCsvFileName(picked?.name || '');
                  setDraftField('csv', !!picked);
                }}
                required
              />
              <span className="file-picker-trigger" aria-hidden="true">
                {tx('选择文件', 'Choose file')}
              </span>
              <span className={'file-picker-name' + (csvFileName ? ' has-file' : '')} aria-hidden="true">
                {csvFileName || tx('未选择文件', 'No file selected')}
              </span>
            </span>
          </label>
          <div className="form-actions">
            <Button type="submit" disabled={busy}>
              {tx('预览并提交审批', 'Preview and submit')}
            </Button>
            <Button asChild variant="outline">
              <a href={'/api/backup/csv/template?type=' + csvType} download={'rollbook-' + csvType + '.csv'}>
                {tx('下载模板', 'Download template')}
              </a>
            </Button>
          </div>
        </form>
      </section>
      <section className="section" id="backup-imports">
        <h3>{tx('导入审批', 'Import approvals')}</h3>
        {!loading && !imports.length && <div className="empty">{tx('暂无记录', 'No records yet')}</div>}
        {imports.map((item) => (
          <div className="row" key={item.id}>
            <div className="row-main">
              <strong>
                {item.kind === 'merge'
                  ? tx('合并导入', 'Merge import')
                  : item.kind === 'full'
                    ? tx('完整恢复', 'Full restore')
                    : tx('清册恢复', 'Catalog restore')}
              </strong>
              <small>
                <span className="mono">{item.proposer}</span> ·{' '}
                <time dateTime={item.created_at} title={item.created_at} className="mono">
                  {formatDateTime(item.created_at, en)}
                </time>{' '}
                <StatusBadge status={item.state} />
              </small>
              {item.state === 'pending' && <PreviewSummary preview={item.preview} en={en} />}
            </div>
            {item.state === 'pending' && (
              <div className="controls">
                <Button variant="destructive" disabled={busy} onClick={() => void decide(item, 'approve')}>
                  {item.kind === 'merge' ? tx('批准合并', 'Approve merge') : tx('批准恢复', 'Approve restore')}
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void decide(item, 'reject')}>
                  {tx('驳回', 'Reject')}
                </Button>
              </div>
            )}
          </div>
        ))}
      </section>
    </>
  );
}

function PreviewSummary({ preview, en }: { preview: unknown; en: boolean }) {
  const data = (preview && typeof preview === 'object' ? preview : {}) as Record<string, any>;
  const differences = Object.entries(data.differences || {}) as [string, Record<string, number>][];
  const totals = { added: 0, modified: 0, deleted: 0 };
  for (const [, count] of differences) {
    for (const key of Object.keys(totals) as (keyof typeof totals)[]) {
      totals[key] += Number(count?.[key] || 0);
    }
  }
  if (!differences.length) {
    totals.added = Number(data.counts?.create || 0);
    totals.modified = Number(data.counts?.update || 0);
    totals.deleted = Number(data.counts?.delete || 0);
  }
  const tx = (zh: string, english: string) => (en ? english : zh);
  const objects = Array.isArray(data.objects) ? data.objects : [];
  const lost = Array.isArray(data.lost_changes) ? data.lost_changes : [];
  return (
    <div className="settings-preview">
      <div className="settings-preview-totals">
        <span>
          {tx('新增', 'Added')} {totals.added}
        </span>
        <span>
          {tx('更新', 'Updated')} {totals.modified}
        </span>
        <span>
          {tx('删除', 'Deleted')} {totals.deleted}
        </span>
        <span>
          {tx('冲突', 'Conflicts')}{' '}
          {Number(data.counts?.conflict || objects.filter((item: any) => item.reason).length)}
        </span>
      </div>
      {differences.length > 0 && (
        <dl>
          {differences.map(([type, count]) => (
            <div key={type}>
              <dt>{type}</dt>
              <dd className="mono">
                +{count.added || 0} / ~{count.modified || 0} / −{count.deleted || 0}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {objects.length > 0 && (
        <details>
          <summary>
            {tx('受影响对象与冲突原因', 'Affected objects and conflict reasons')} ({objects.length})
          </summary>
          <ul>
            {objects.map((item: any, index: number) => (
              <li key={index}>
                {item.type} · <span className="mono">{item.id}</span> · {item.action}
                {item.reason && ` · ${item.reason}`}
              </li>
            ))}
          </ul>
        </details>
      )}
      {lost.length > 0 && (
        <div className="settings-banner" role="alert">
          {tx('可能丢失的变更', 'Potentially lost changes')} ({lost.length})
          <ul>
            {lost.map((item: any, index: number) => (
              <li key={index}>
                <span className="mono">{item.object_id || item.id}</span> · {item.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      <details>
        <summary>{tx('查看原始预览 JSON', 'View raw preview JSON')}</summary>
        <pre className="diff">{JSON.stringify(preview, null, 2)}</pre>
      </details>
    </div>
  );
}
