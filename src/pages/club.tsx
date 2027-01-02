import {type FormEvent, useCallback, useEffect, useState} from 'react';
import Link from '@docusaurus/Link';
import {useHistory, useLocation} from '@docusaurus/router';
import {translate} from '@docusaurus/Translate';
import Layout from '@theme/Layout';
import {
  clearGoodloopSession,
  downloadMyPostsZip,
  loadGoodloopSession,
  resolveClubApiBase,
  startGoodloopLogin,
  subscribeGoodloopSession,
  type GoodloopSession,
} from '../auth/cuspnow';
import s from './club.module.css';

type TopicCategory = 'question' | 'write_in' | 'interest';

interface TopicSummary {
  id: string;
  category: TopicCategory;
  title: string;
  relatedUrl: string | null;
  aiAssisted: boolean;
  authorHandle: string;
  authorDisplayName: string;
  replyCount: number;
  createdAt: string;
}

interface TopicDetail {
  topic: {
    id: string;
    category: TopicCategory;
    title: string;
    bodyMarkdown: string;
    relatedUrl: string | null;
    aiAssisted: boolean;
    authorHandle: string;
    authorDisplayName: string;
    createdAt: string;
  };
  replies: Array<{
    id: string;
    bodyMarkdown: string;
    aiAssisted: boolean;
    authorHandle: string;
    authorDisplayName: string;
    createdAt: string;
  }>;
}

interface PendingDraft {
  category: TopicCategory;
  title: string;
  bodyMarkdown: string;
  relatedUrl: string;
  aiAssisted: boolean;
}

const DRAFT_STORAGE_KEY = 'goodloop_club_draft_v1';

const CATEGORY_LABELS: Record<TopicCategory, string> = {
  question: '问题求助',
  write_in: '实测反馈',
  interest: '兴趣话题',
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeRelatedUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
  if (trimmed.startsWith('/')) return `https://goodloop.si${trimmed}`;
  return trimmed;
}

function parseDraftFromHash(hash: string): Partial<PendingDraft> | null {
  const prefix = '#draft=';
  if (!hash.startsWith(prefix)) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(hash.slice(prefix.length))) as Record<string, unknown>;
    const cat = parsed.category;
    const category: TopicCategory =
      cat === 'write_in' || cat === 'interest' || cat === 'question' ? cat : 'question';
    return {
      category,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      bodyMarkdown: typeof parsed.bodyMarkdown === 'string' ? parsed.bodyMarkdown : '',
      relatedUrl: typeof parsed.relatedUrl === 'string' ? parsed.relatedUrl : '',
      aiAssisted: parsed.source === 'iwalk_tools' ? true : Boolean(parsed.aiAssisted),
    };
  } catch {
    return null;
  }
}

function loadSavedDraft(): Partial<PendingDraft> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<PendingDraft>;
  } catch {
    return null;
  }
}

function saveDraft(draft: PendingDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage errors.
  }
}

function clearSavedDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export default function ClubPage() {
  const location = useLocation();
  const history = useHistory();
  const searchParams = new URLSearchParams(location.search);
  const activeTopicId = searchParams.get('topic') || '';
  const relatedFilter = searchParams.get('related') || '';
  const wantsCompose = searchParams.get('compose') === '1';

  const [session, setSession] = useState<GoodloopSession | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | TopicCategory>('all');
  const [topics, setTopics] = useState<TopicSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [detail, setDetail] = useState<TopicDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [draftCategory, setDraftCategory] = useState<TopicCategory>('question');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftRelated, setDraftRelated] = useState('');
  const [draftAiAssisted, setDraftAiAssisted] = useState(false);
  const [submittingTopic, setSubmittingTopic] = useState(false);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [topicNotice, setTopicNotice] = useState<string | null>(null);

  const [replyBody, setReplyBody] = useState('');
  const [replyAiAssisted, setReplyAiAssisted] = useState(false);
  const [submittingReply, setSubmittingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  useEffect(() => {
    setSession(loadGoodloopSession());
    return subscribeGoodloopSession(setSession);
  }, []);

  useEffect(() => {
    const hashDraft = parseDraftFromHash(location.hash);
    const storedDraft = loadSavedDraft();
    const incoming = hashDraft ?? (wantsCompose ? storedDraft : null);
    if (incoming) {
      setComposerOpen(true);
      if (incoming.category) setDraftCategory(incoming.category);
      if (incoming.title) setDraftTitle(incoming.title);
      if (incoming.bodyMarkdown) setDraftBody(incoming.bodyMarkdown);
      if (incoming.relatedUrl) setDraftRelated(incoming.relatedUrl);
      if (typeof incoming.aiAssisted === 'boolean') setDraftAiAssisted(incoming.aiAssisted);
      if (hashDraft) {
        saveDraft({
          category: incoming.category ?? 'question',
          title: incoming.title ?? '',
          bodyMarkdown: incoming.bodyMarkdown ?? '',
          relatedUrl: incoming.relatedUrl ?? '',
          aiAssisted: Boolean(incoming.aiAssisted),
        });
      }
    } else if (wantsCompose) {
      setComposerOpen(true);
    }
    if (relatedFilter && !draftRelated) {
      setDraftRelated(relatedFilter);
    }
  }, [location.hash, wantsCompose, relatedFilter]);

  const fetchTopics = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const apiBase = resolveClubApiBase();
      const qs = new URLSearchParams();
      if (categoryFilter !== 'all') qs.set('category', categoryFilter);
      if (relatedFilter) qs.set('related', relatedFilter);
      const url = `${apiBase}/topics${qs.toString() ? `?${qs.toString()}` : ''}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {topics?: TopicSummary[]};
      setTopics(Array.isArray(json.topics) ? json.topics : []);
    } catch {
      setListError('暂时无法加载话题列表，请稍后重试。');
    } finally {
      setLoadingList(false);
    }
  }, [categoryFilter, relatedFilter]);

  const fetchTopicDetail = useCallback(async (topicId: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await fetch(`${resolveClubApiBase()}/topics/${encodeURIComponent(topicId)}`);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {message?: string};
        throw new Error(err.message || `HTTP ${res.status}`);
      }
      const json = (await res.json()) as TopicDetail;
      setDetail(json);
    } catch (err) {
      setDetail(null);
      setDetailError(err instanceof Error ? err.message : '无法加载该主题帖。');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (activeTopicId) {
      void fetchTopicDetail(activeTopicId);
    } else {
      setDetail(null);
      void fetchTopics();
    }
  }, [activeTopicId, fetchTopicDetail, fetchTopics]);

  async function handleSubmitTopic(event: FormEvent) {
    event.preventDefault();
    setTopicError(null);
    setTopicNotice(null);

    const title = draftTitle.trim();
    const bodyMarkdown = draftBody.trim();
    if (title.length < 4) {
      setTopicError('标题至少需要 4 个字。');
      return;
    }
    if (bodyMarkdown.length < 10) {
      setTopicError('正文至少需要 10 个字。');
      return;
    }

    const currentDraft: PendingDraft = {
      category: draftCategory,
      title,
      bodyMarkdown,
      relatedUrl: draftRelated.trim(),
      aiAssisted: draftAiAssisted,
    };

    if (!session) {
      saveDraft(currentDraft);
      void startGoodloopLogin('/club?compose=1');
      return;
    }

    setSubmittingTopic(true);
    try {
      const res = await fetch(`${resolveClubApiBase()}/topics`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify({
          category: draftCategory,
          title,
          bodyMarkdown,
          relatedUrl: normalizeRelatedUrl(draftRelated),
          aiAssisted: draftAiAssisted,
        }),
      });
      if (res.status === 401) {
        saveDraft(currentDraft);
        clearGoodloopSession();
        setTopicError('登录已过期，草稿已保存在当前标签页，请重新登录后发布。');
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {code?: string; message?: string};
        if (err.code === 'newcomer-post-throttled') {
          saveDraft(currentDraft);
        }
        setTopicError(err.message || `发布失败（HTTP ${res.status}）`);
        return;
      }
      const created = (await res.json()) as {id: string};
      clearSavedDraft();
      setDraftTitle('');
      setDraftBody('');
      setDraftAiAssisted(false);
      setComposerOpen(false);
      history.push(`/club?topic=${encodeURIComponent(created.id)}`);
    } catch {
      setTopicError('网络异常，发布未完成。');
    } finally {
      setSubmittingTopic(false);
    }
  }

  async function handleSubmitReply(event: FormEvent) {
    event.preventDefault();
    if (!activeTopicId) return;
    setReplyError(null);
    const text = replyBody.trim();
    if (text.length < 2) {
      setReplyError('回复至少需要 2 个字。');
      return;
    }
    if (!session) {
      void startGoodloopLogin(`/club?topic=${encodeURIComponent(activeTopicId)}`);
      return;
    }

    setSubmittingReply(true);
    try {
      const res = await fetch(`${resolveClubApiBase()}/topics/${encodeURIComponent(activeTopicId)}/replies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify({
          bodyMarkdown: text,
          aiAssisted: replyAiAssisted,
        }),
      });
      if (res.status === 401) {
        clearGoodloopSession();
        setReplyError('登录已过期，请重新登录后再回复。');
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {message?: string};
        setReplyError(err.message || `回复失败（HTTP ${res.status}）`);
        return;
      }
      setReplyBody('');
      setReplyAiAssisted(false);
      await fetchTopicDetail(activeTopicId);
    } catch {
      setReplyError('网络异常，回复未发送。');
    } finally {
      setSubmittingReply(false);
    }
  }

  async function handleExport() {
    if (!session || exporting) return;
    setExporting(true);
    setExportNotice(null);
    const result = await downloadMyPostsZip(session.accessToken);
    setExporting(false);
    if (result.ok) {
      setExportNotice('已开始下载你的全部公开帖子与回复（.zip）。');
    } else {
      setExportNotice(result.error);
    }
  }

  const pageTitle = translate({id: 'club.page.title', message: '社区'});
  const pageDesc = translate({
    id: 'club.page.description',
    message: '在 Goodloop 记录真实问题、手册实测反馈与兴趣讨论。',
  });

  return (
    <Layout title={pageTitle} description={pageDesc}>
      <main id="goodloop-club" className={s.page}>
        <header className={s.header}>
          <div>
            <h1 className={s.title}>{pageTitle}</h1>
            <p className={s.subtitle}>
              {translate({
                id: 'club.page.subtitle',
                message: '记录卡住的问题、手册实测反馈和值得继续做的点子。',
              })}
            </p>
          </div>
          <div className={s.actions}>
            {session ? (
              <button
                type="button"
                className={s.ghostBtn}
                disabled={exporting}
                onClick={() => void handleExport()}
              >
                {exporting ? '正在导出…' : '导出我的帖子 (.zip)'}
              </button>
            ) : null}
            {!activeTopicId ? (
              <button
                type="button"
                className={s.primaryBtn}
                onClick={() => setComposerOpen((open) => !open)}
              >
                {composerOpen ? '收起发帖' : '发帖'}
              </button>
            ) : null}
          </div>
        </header>

        {exportNotice ? <p className={s.notice} role="status">{exportNotice}</p> : null}

        {activeTopicId ? (
          <section className={s.detail}>
            <Link className={s.backLink} to="/club">
              ← 返回话题列表
            </Link>
            {loadingDetail ? (
              <p className={s.empty}>正在加载主题…</p>
            ) : detailError ? (
              <p className={s.error} role="alert">{detailError}</p>
            ) : detail ? (
              <>
                <h2 className={s.detailTitle}>{detail.topic.title}</h2>
                <div className={s.meta}>
                  <span className={s.tag}>{CATEGORY_LABELS[detail.topic.category] ?? detail.topic.category}</span>
                  <span>@{detail.topic.authorHandle}</span>
                  <span>{formatDate(detail.topic.createdAt)}</span>
                  {detail.topic.aiAssisted ? <span className={s.tag}>AI 辅助</span> : null}
                  {detail.topic.relatedUrl ? (
                    <a href={detail.topic.relatedUrl} target="_blank" rel="noopener noreferrer">
                      关联页面
                    </a>
                  ) : null}
                </div>
                <div className={s.body}>{detail.topic.bodyMarkdown}</div>

                <div className={s.repliesSection}>
                  <h3 className={s.repliesTitle}>回复（{detail.replies.length}）</h3>
                  {detail.replies.length === 0 ? (
                    <p className={s.empty}>还没有回复。</p>
                  ) : (
                    detail.replies.map((reply) => (
                      <article key={reply.id} className={s.replyItem}>
                        <div className={s.meta}>
                          <span>@{reply.authorHandle}</span>
                          <span>{formatDate(reply.createdAt)}</span>
                          {reply.aiAssisted ? <span className={s.tag}>AI 辅助</span> : null}
                        </div>
                        <div className={s.replyBody}>{reply.bodyMarkdown}</div>
                      </article>
                    ))
                  )}

                  {session ? (
                    <form className={s.replyForm} noValidate onSubmit={(e) => void handleSubmitReply(e)}>
                      <label className={s.field}>
                        <span className={s.label}>写下你的回复</span>
                        <textarea
                          className={s.textarea}
                          value={replyBody}
                          onChange={(e) => setReplyBody(e.target.value)}
                          placeholder="补充实测结果、具体步骤或不同做法…"
                        />
                      </label>
                      {replyError ? <p className={s.error} role="alert">{replyError}</p> : null}
                      <div className={s.formFooter}>
                        <label className={s.checkboxRow}>
                          <input
                            type="checkbox"
                            checked={replyAiAssisted}
                            onChange={(e) => setReplyAiAssisted(e.target.checked)}
                          />
                          <span>包含 AI 辅助整理</span>
                        </label>
                        <button type="submit" className={s.primaryBtn} disabled={submittingReply}>
                          {submittingReply ? '正在发送…' : '发送回复'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className={s.loginPrompt}>
                      <span>登录后即可参与回复。</span>
                      <button
                        type="button"
                        className={s.primaryBtn}
                        onClick={() => void startGoodloopLogin(`/club?topic=${encodeURIComponent(activeTopicId)}`)}
                      >
                        登录并回复
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </section>
        ) : (
          <>
            {relatedFilter ? (
              <div className={s.filterBanner}>
                <span>关联页面筛选：{relatedFilter}</span>
                <Link className={s.ghostBtn} to="/club">
                  查看全部话题
                </Link>
              </div>
            ) : null}

            {composerOpen ? (
              <form className={s.composer} noValidate onSubmit={(e) => void handleSubmitTopic(e)}>
                <h2 className={s.composerTitle}>发布新话题</h2>
                <label className={s.field}>
                  <span className={s.label}>分类</span>
                  <select
                    className={s.select}
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value as TopicCategory)}
                  >
                    <option value="question">问题求助</option>
                    <option value="write_in">实测反馈</option>
                    <option value="interest">兴趣话题</option>
                  </select>
                </label>
                <label className={s.field}>
                  <span className={s.label}>标题</span>
                  <input
                    className={s.input}
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="用一句话说明问题或主题（至少 4 个字）"
                  />
                </label>
                <label className={s.field}>
                  <span className={s.label}>正文</span>
                  <textarea
                    className={s.textarea}
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                    placeholder="写清楚上下文、已尝试的步骤和遇到的现象（至少 10 个字）"
                  />
                </label>
                <label className={s.field}>
                  <span className={s.label}>关联页面链接（可选）</span>
                  <input
                    className={s.input}
                    type="text"
                    value={draftRelated}
                    onChange={(e) => setDraftRelated(e.target.value)}
                    placeholder="/start/handbook 或 https://goodloop.si/..."
                  />
                </label>
                {topicError ? <p className={s.error} role="alert">{topicError}</p> : null}
                {topicNotice ? <p className={s.notice} role="status">{topicNotice}</p> : null}
                <div className={s.formFooter}>
                  <label className={s.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={draftAiAssisted}
                      onChange={(e) => setDraftAiAssisted(e.target.checked)}
                    />
                    <span>包含 AI 辅助整理</span>
                  </label>
                  <div className={s.actions}>
                    <button
                      type="button"
                      className={s.ghostBtn}
                      onClick={() => {
                        saveDraft({
                          category: draftCategory,
                          title: draftTitle,
                          bodyMarkdown: draftBody,
                          relatedUrl: draftRelated,
                          aiAssisted: draftAiAssisted,
                        });
                        setTopicNotice('草稿已保存在当前标签页。');
                      }}
                    >
                      保存草稿
                    </button>
                    <button type="submit" className={s.primaryBtn} disabled={submittingTopic}>
                      {!session ? '登录后发布' : submittingTopic ? '正在发布…' : '发布话题'}
                    </button>
                  </div>
                </div>
              </form>
            ) : null}

            <div className={s.categories} role="tablist" aria-label="话题分类">
              {(['all', 'question', 'write_in', 'interest'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={categoryFilter === cat}
                  className={`${s.catBtn} ${categoryFilter === cat ? s.catBtnActive : ''}`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat === 'all' ? '全部' : CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            {loadingList ? (
              <p className={s.empty}>正在加载话题…</p>
            ) : listError ? (
              <p className={s.error} role="alert">{listError}</p>
            ) : topics.length === 0 ? (
              <p className={s.empty}>当前分类下还没有话题。</p>
            ) : (
              <ul className={s.list}>
                {topics.map((topic) => (
                  <li key={topic.id} className={s.row}>
                    <div className={s.rowHead}>
                      <Link className={s.topicLink} to={`/club?topic=${encodeURIComponent(topic.id)}`}>
                        {topic.title}
                      </Link>
                    </div>
                    <div className={s.meta}>
                      <span className={s.tag}>{CATEGORY_LABELS[topic.category] ?? topic.category}</span>
                      <span>@{topic.authorHandle}</span>
                      <span>{topic.replyCount} 条回复</span>
                      <span>{formatDate(topic.createdAt)}</span>
                      {topic.aiAssisted ? <span className={s.tag}>AI 辅助</span> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </Layout>
  );
}
