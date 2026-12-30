import {useCallback, useEffect, useState} from 'react';
import {studioApi, type StudioSubmissionItem, type StudioUser} from '../api.ts';
import type {IngestCandidate} from './StreamsInboxView.tsx';

const PENDING_HANDOFF_KEY = 'goodloop_pending_handoff';

export interface ContributorViewProps {
  user: StudioUser;
  handoff: IngestCandidate | null;
  onClearHandoff: () => void;
  onSynced: (payload: {slug: string; doc: string; url: string; groupPath: string[]; mode: 'commit' | 'pr'; prUrl?: string}) => void;
  onStatus: (msg: {tone: 'ok' | 'err'; text: string}) => void;
}

const STATUS_LABELS: Record<StudioSubmissionItem['status'], string> = {
  pending: '待审核',
  accepted: '已收录',
  rejected: '未收录',
  withdrawn: '已撤回',
};

export function ContributorView({user, handoff, onClearHandoff, onSynced, onStatus}: ContributorViewProps) {
  const [title, setTitle] = useState(handoff?.title ?? '');
  const [titleDirty, setTitleDirty] = useState(false);
  const [targetGroupId, setTargetGroupId] = useState('');
  const [sourcePublic, setSourcePublic] = useState(handoff?.sourcePublic ?? true);
  const [portableMarkdown, setPortableMarkdown] = useState(handoff?.rawContent ?? '');
  const [bodyDirty, setBodyDirty] = useState(false);
  const [streamOrigin, setStreamOrigin] = useState(handoff?.streamOrigin ?? user.streamOrigin ?? '');
  const [submissions, setSubmissions] = useState<StudioSubmissionItem[]>([]);
  const [confirmWithdrawId, setConfirmWithdrawId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!handoff) return;
    if (!titleDirty) setTitle(handoff.title);
    if (!bodyDirty && handoff.rawContent) setPortableMarkdown(handoff.rawContent);
    setSourcePublic(handoff.sourcePublic);
    if (handoff.streamOrigin) setStreamOrigin(handoff.streamOrigin);
  }, [handoff, titleDirty, bodyDirty]);

  const loadMine = useCallback(async () => {
    try {
      const res = await studioApi.listMySubmissions();
      setSubmissions(res.submissions);
    } catch (err) {
      onStatus({tone: 'err', text: err instanceof Error ? err.message : '无法加载投稿记录'});
    }
  }, [onStatus]);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length < 2) {
      onStatus({tone: 'err', text: '请填写至少 2 字的标题'});
      return;
    }
    if (portableMarkdown.trim().length < 10) {
      onStatus({tone: 'err', text: '请填写至少 10 字的正文内容'});
      return;
    }
    setSubmitting(true);
    try {
      const created = await studioApi.createSubmission({
        title: title.trim(),
        portableMarkdown: portableMarkdown.trim(),
        targetGroupId: targetGroupId || null,
        sourcePublic,
        sourceSlug: handoff?.slug,
        streamOrigin: streamOrigin.trim() || null,
      });
      try {
        window.sessionStorage.removeItem(PENDING_HANDOFF_KEY);
      } catch {
        // ignore storage errors
      }
      onClearHandoff();
      setTitle('');
      setTitleDirty(false);
      setPortableMarkdown('');
      setBodyDirty(false);
      onSynced({
        slug: created.sourceSlug,
        doc: created.sourceSlug,
        url: 'https://studio.goodloop.si',
        groupPath: [targetGroupId || 'pending'],
        mode: 'pr',
      });
      onStatus({tone: 'ok', text: `已提交「${created.title}」进入 Goodloop 待审列表`});
      await loadMine();
    } catch (err) {
      onStatus({tone: 'err', text: err instanceof Error ? err.message : '投稿提交失败'});
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdraw(id: string) {
    try {
      await studioApi.withdrawSubmission(id);
      setConfirmWithdrawId(null);
      onSynced({
        slug: id,
        doc: id,
        url: 'https://studio.goodloop.si',
        groupPath: ['withdrawn'],
        mode: 'pr',
      });
      onStatus({tone: 'ok', text: '稿件已撤回'});
      await loadMine();
    } catch (err) {
      onStatus({tone: 'err', text: err instanceof Error ? err.message : '撤回失败'});
    }
  }

  return (
    <section className="studio-canvas stack" style={{maxWidth: 720, margin: '0 auto'}}>
      <div className="stack" style={{gap: 12}}>
        <h2 style={{margin: 0}}>向 Goodloop 提交方法稿件</h2>
        {handoff ? (
          <p className="muted" style={{margin: 0, fontSize: 13}}>
            已载入来自博客草稿：{handoff.title}
          </p>
        ) : null}

        <form id="studio-submit-form" noValidate onSubmit={e => void handleSubmit(e)} className="stack" style={{gap: 12}}>
          <label className="stack" style={{gap: 4}}>
            <span>标题</span>
            <input
              id="studio-title"
              className="input"
              value={title}
              data-user-dirty={titleDirty ? 'true' : undefined}
              onChange={e => {
                setTitle(e.target.value);
                setTitleDirty(true);
              }}
            />
          </label>

          <label className="stack" style={{gap: 4}}>
            <span>建议归入栏目</span>
            <select className="select" value={targetGroupId} onChange={e => setTargetGroupId(e.target.value)}>
              <option value="">由编辑决定（默认）</option>
              <option value="prompt-guide">Prompt 手册</option>
              <option value="information">信息流</option>
              <option value="tools">工具箱</option>
            </select>
          </label>

          <fieldset style={{border: 0, padding: 0, margin: 0}} className="stack">
            <legend style={{fontSize: 14, marginBottom: 6}}>原文链接公开设置</legend>
            <label className="row" style={{gap: 8}}>
              <input type="radio" name="sourcePublic" checked={sourcePublic} onChange={() => setSourcePublic(true)} />
              <span>公开我的博客原文链接并保留署名（默认）</span>
            </label>
            <label className="row" style={{gap: 8}}>
              <input type="radio" name="sourcePublic" checked={!sourcePublic} onChange={() => setSourcePublic(false)} />
              <span>仅提交脱敏方法正文，不公开原博客链接</span>
            </label>
          </fieldset>

          <label className="stack" style={{gap: 4}}>
            <span>个人博客地址（可选）</span>
            <input
              className="input mono"
              placeholder="https://your-blog.example.com"
              value={streamOrigin}
              onChange={e => setStreamOrigin(e.target.value)}
            />
          </label>

          <label className="stack" style={{gap: 4}}>
            <span>正文（portable-markdown/v1）</span>
            <textarea
              id="studio-markdown"
              className="textarea"
              rows={8}
              value={portableMarkdown}
              data-user-dirty={bodyDirty ? 'true' : undefined}
              onChange={e => {
                setPortableMarkdown(e.target.value);
                setBodyDirty(true);
              }}
            />
          </label>

          <div>
            <button id="studio-submit-btn" type="submit" className="btn btn-primary" aria-busy={submitting}>
              提交到 Goodloop 待审列表
            </button>
          </div>
        </form>
      </div>

      <div className="stack" style={{gap: 10, marginTop: 24}}>
        <h3 style={{margin: 0}}>我的投稿记录</h3>
        {submissions.length === 0 ? (
          <p className="muted" style={{margin: 0}}>
            暂无投稿记录
          </p>
        ) : (
          <div className="list-clean">
            {submissions.map(sub => (
              <div className="list-row" key={sub.id} style={{flexDirection: 'column', alignItems: 'stretch', gap: 8}}>
                <div className="row" style={{justifyContent: 'space-between', width: '100%'}}>
                  <div className="list-row-main">
                    <span className="list-row-title">{sub.title}</span>
                    <span className="list-row-meta">
                      {STATUS_LABELS[sub.status]} · {sub.createdAt.slice(0, 16).replace('T', ' ')}
                      {sub.reviewNote ? ` · 审稿说明：${sub.reviewNote}` : ''}
                    </span>
                  </div>
                  {(sub.status === 'pending' || sub.status === 'accepted') && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      data-testid={`withdraw-${sub.id}`}
                      onClick={() => setConfirmWithdrawId(sub.id)}
                    >
                      {sub.status === 'accepted' ? '申请撤回下线' : '撤回'}
                    </button>
                  )}
                </div>

                {confirmWithdrawId === sub.id ? (
                  <div className="row" style={{gap: 8}}>
                    <span>确认撤回「{sub.title}」？</span>
                    <button
                      type="button"
                      className="btn btn-danger"
                      data-testid={`confirm-withdraw-${sub.id}`}
                      onClick={() => void handleWithdraw(sub.id)}
                    >
                      确认撤回
                    </button>
                    <button type="button" className="btn" onClick={() => setConfirmWithdrawId(null)}>
                      取消
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
