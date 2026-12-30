export interface D1PreparedLike {
  bind(...values: unknown[]): D1PreparedLike;
  all<T = Record<string, unknown>>(): Promise<{results?: T[]}>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{meta?: {changes?: number}}>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedLike;
}

export interface StudioSubmissionRecord {
  id: string;
  submitterUserId: string;
  submitterHandle: string;
  streamOrigin: string | null;
  sourceSlug: string;
  title: string;
  targetGroupId: string | null;
  portableMarkdown: string;
  contentSha256: string;
  sourcePublic: boolean;
  lang: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  reviewNote: string | null;
  mergedDocId: string | null;
  mergedPrUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudioOAuthStateRecord {
  codeVerifier: string;
  handshakeId: string | null;
}

export interface CuspnowVerifiedClaims {
  iss: string;
  sub: string;
  aud: string;
  handle: string;
  display_name?: string;
  stream_origin?: string | null;
  trust_level?: number;
  actor_type?: 'human' | 'bot';
  bot_id?: string;
  owner_sub?: string;
  exp: number;
  nbf?: number;
}

export interface BotApprovalTicketClaims {
  iss: string;
  sub: string;
  aud: string;
  owner_sub: string;
  bot_id: string;
  approval_id: string;
  risk_category: 'private_data_read' | 'paid_spend' | 'public_publish';
  payload_sha256: string;
  exp: number;
  jti: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const bin = atob(padded);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

export async function pkceS256(verifier: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return bytesToBase64Url(new Uint8Array(buf));
}

export function randomBase64Url(bytesLen = 32): string {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

interface JwkKey {
  kty: string;
  crv: string;
  kid: string;
  x: string;
}

const jwksCache = new Map<string, {keys: JwkKey[]; fetchedAt: number}>();

async function fetchJwksKeys(issuer: string, fetcher: typeof fetch, force = false): Promise<JwkKey[]> {
  const cached = jwksCache.get(issuer);
  if (!force && cached && Date.now() - cached.fetchedAt < 15 * 60_000) {
    return cached.keys;
  }
  const res = await fetcher(`${issuer.replace(/\/+$/, '')}/.well-known/jwks.json`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`JWKS fetch failed: HTTP ${res.status}`);
  const data = (await res.json()) as {keys?: JwkKey[]};
  const keys = Array.isArray(data.keys) ? data.keys : [];
  jwksCache.set(issuer, {keys, fetchedAt: Date.now()});
  return keys;
}

async function verifyEd25519JwtInternal<T extends Record<string, unknown>>(
  token: string,
  issuer: string,
  expectedAud: string,
  fetcher: typeof fetch,
  expectedTyp?: string,
): Promise<T> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed JWT');
  const [hB64, pB64, sB64] = parts as [string, string, string];
  const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(hB64))) as {
    alg?: string;
    kid?: string;
    typ?: string;
  };
  if (header.alg !== 'EdDSA' || !header.kid) throw new Error('Unsupported JWT alg or missing kid');
  if (expectedTyp && header.typ !== expectedTyp) throw new Error(`Unexpected JWT typ: ${String(header.typ)}`);

  let keys = await fetchJwksKeys(issuer, fetcher, false);
  let jwk = keys.find(k => k.kid === header.kid && k.kty === 'OKP' && k.crv === 'Ed25519');
  if (!jwk) {
    keys = await fetchJwksKeys(issuer, fetcher, true);
    jwk = keys.find(k => k.kid === header.kid && k.kty === 'OKP' && k.crv === 'Ed25519');
  }
  if (!jwk) throw new Error('Unknown signing key kid');

  const pubKey = await crypto.subtle.importKey(
    'jwk',
    {kty: 'OKP', crv: 'Ed25519', x: jwk.x},
    {name: 'Ed25519'},
    false,
    ['verify'],
  );
  const ok = await crypto.subtle.verify(
    {name: 'Ed25519'},
    pubKey,
    base64UrlToBytes(sB64),
    new TextEncoder().encode(`${hB64}.${pB64}`),
  );
  if (!ok) throw new Error('Invalid JWT signature');

  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(pB64))) as T;
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.iss !== issuer.replace(/\/+$/, '')) throw new Error('JWT issuer mismatch');
  if (payload.aud !== expectedAud) throw new Error('JWT audience mismatch');
  if (typeof payload.exp !== 'number' || payload.exp + 30 <= nowSec) throw new Error('JWT expired');
  return payload;
}

export async function verifyCuspnowJwt(
  token: string,
  issuer: string,
  expectedClientId: string,
  fetcher: typeof fetch,
): Promise<CuspnowVerifiedClaims> {
  return verifyEd25519JwtInternal<CuspnowVerifiedClaims & Record<string, unknown>>(
    token,
    issuer,
    expectedClientId,
    fetcher,
  );
}

export async function verifyCuspnowBotApprovalJwt(
  token: string,
  issuer: string,
  expectedClientId: string,
  fetcher: typeof fetch,
): Promise<BotApprovalTicketClaims> {
  return verifyEd25519JwtInternal<BotApprovalTicketClaims & Record<string, unknown>>(
    token,
    issuer,
    expectedClientId,
    fetcher,
    'bot-approval+jwt',
  );
}

export interface StudioSubmissionsStore {
  putAtomicHandshake(handshakeId: string, tokenValue: string, ttlSec: number): Promise<void>;
  consumeAtomicHandshake(handshakeId: string): Promise<string | null>;
  saveOAuthState(stateSha256: string, codeVerifier: string, handshakeId: string | null, ttlSec: number): Promise<void>;
  consumeOAuthState(stateSha256: string): Promise<StudioOAuthStateRecord | null>;
  consumeBotApprovalJti(jti: string, botId: string, ownerSub: string): Promise<boolean>;
  createSubmission(input: Omit<StudioSubmissionRecord, 'status' | 'reviewNote' | 'mergedDocId' | 'mergedPrUrl'>): Promise<StudioSubmissionRecord>;
  listSubmissionsByUser(userId: string): Promise<StudioSubmissionRecord[]>;
  listAllSubmissions(): Promise<StudioSubmissionRecord[]>;
  getSubmissionById(id: string): Promise<StudioSubmissionRecord | null>;
  withdrawSubmission(id: string, userId: string): Promise<boolean>;
  rejectSubmission(id: string, reviewNote: string): Promise<boolean>;
  acceptSubmission(id: string, mergedDocId: string, mergedPrUrl: string | null): Promise<boolean>;
}

function mapSubmissionRow(r: Record<string, unknown>): StudioSubmissionRecord {
  return {
    id: String(r.id),
    submitterUserId: String(r.submitter_user_id),
    submitterHandle: String(r.submitter_handle),
    streamOrigin: typeof r.stream_origin === 'string' ? r.stream_origin : null,
    sourceSlug: String(r.source_slug),
    title: String(r.title),
    targetGroupId: typeof r.target_group_id === 'string' ? r.target_group_id : null,
    portableMarkdown: String(r.portable_markdown),
    contentSha256: String(r.content_sha256),
    sourcePublic: Number(r.source_public) !== 0,
    lang: String(r.lang || 'zh-CN'),
    status: String(r.status) as StudioSubmissionRecord['status'],
    reviewNote: typeof r.review_note === 'string' ? r.review_note : null,
    mergedDocId: typeof r.merged_doc_id === 'string' ? r.merged_doc_id : null,
    mergedPrUrl: typeof r.merged_pr_url === 'string' ? r.merged_pr_url : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export class D1SubmissionsStore implements StudioSubmissionsStore {
  readonly #db: D1DatabaseLike;

  constructor(db: D1DatabaseLike) {
    this.#db = db;
  }

  async putAtomicHandshake(handshakeId: string, tokenValue: string, ttlSec: number): Promise<void> {
    const now = Date.now();
    await this.#db
      .prepare(
        `INSERT INTO studio_handshakes (handshake_id, token_value, expires_at, consumed_at, created_at)
         VALUES (?, ?, ?, NULL, ?)
         ON CONFLICT(handshake_id) DO UPDATE SET token_value = excluded.token_value, expires_at = excluded.expires_at, consumed_at = NULL`,
      )
      .bind(handshakeId, tokenValue, new Date(now + ttlSec * 1000).toISOString(), new Date(now).toISOString())
      .run();
  }

  async consumeAtomicHandshake(handshakeId: string): Promise<string | null> {
    const nowIso = new Date().toISOString();
    const row = await this.#db
      .prepare('SELECT token_value FROM studio_handshakes WHERE handshake_id = ? AND consumed_at IS NULL AND expires_at > ?')
      .bind(handshakeId, nowIso)
      .first<{token_value: string}>();
    if (!row) return null;
    const res = await this.#db
      .prepare('UPDATE studio_handshakes SET consumed_at = ? WHERE handshake_id = ? AND consumed_at IS NULL AND expires_at > ?')
      .bind(nowIso, handshakeId, nowIso)
      .run();
    return Number(res.meta?.changes ?? 0) === 1 ? row.token_value : null;
  }

  async saveOAuthState(stateSha256: string, codeVerifier: string, handshakeId: string | null, ttlSec: number): Promise<void> {
    const now = Date.now();
    await this.#db
      .prepare(
        `INSERT INTO studio_oauth_states (state_sha256, code_verifier, handshake_id, expires_at, consumed_at, created_at)
         VALUES (?, ?, ?, ?, NULL, ?)`,
      )
      .bind(stateSha256, codeVerifier, handshakeId, new Date(now + ttlSec * 1000).toISOString(), new Date(now).toISOString())
      .run();
  }

  async consumeOAuthState(stateSha256: string): Promise<StudioOAuthStateRecord | null> {
    const nowIso = new Date().toISOString();
    const row = await this.#db
      .prepare('SELECT code_verifier, handshake_id FROM studio_oauth_states WHERE state_sha256 = ? AND consumed_at IS NULL AND expires_at > ?')
      .bind(stateSha256, nowIso)
      .first<{code_verifier: string; handshake_id: string | null}>();
    if (!row) return null;
    const res = await this.#db
      .prepare('UPDATE studio_oauth_states SET consumed_at = ? WHERE state_sha256 = ? AND consumed_at IS NULL')
      .bind(nowIso, stateSha256)
      .run();
    if (Number(res.meta?.changes ?? 0) !== 1) return null;
    return {codeVerifier: row.code_verifier, handshakeId: row.handshake_id};
  }

  async consumeBotApprovalJti(jti: string, botId: string, ownerSub: string): Promise<boolean> {
    const res = await this.#db
      .prepare('INSERT OR IGNORE INTO studio_bot_approval_jtis (jti, bot_id, owner_sub, consumed_at) VALUES (?, ?, ?, ?)')
      .bind(jti, botId, ownerSub, new Date().toISOString())
      .run();
    return Number(res.meta?.changes ?? 0) === 1;
  }

  async createSubmission(
    input: Omit<StudioSubmissionRecord, 'status' | 'reviewNote' | 'mergedDocId' | 'mergedPrUrl'>,
  ): Promise<StudioSubmissionRecord> {
    await this.#db
      .prepare(
        `INSERT INTO studio_submissions
          (id, submitter_user_id, submitter_handle, stream_origin, source_slug, title, target_group_id, portable_markdown, content_sha256, source_public, lang, status, review_note, merged_doc_id, merged_pr_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, ?, ?)`,
      )
      .bind(
        input.id,
        input.submitterUserId,
        input.submitterHandle,
        input.streamOrigin,
        input.sourceSlug,
        input.title,
        input.targetGroupId,
        input.portableMarkdown,
        input.contentSha256,
        input.sourcePublic ? 1 : 0,
        input.lang,
        input.createdAt,
        input.updatedAt,
      )
      .run();
    return {...input, status: 'pending', reviewNote: null, mergedDocId: null, mergedPrUrl: null};
  }

  async listSubmissionsByUser(userId: string): Promise<StudioSubmissionRecord[]> {
    const res = await this.#db
      .prepare('SELECT * FROM studio_submissions WHERE submitter_user_id = ? ORDER BY created_at DESC')
      .bind(userId)
      .all();
    return (res.results ?? []).map(mapSubmissionRow);
  }

  async listAllSubmissions(): Promise<StudioSubmissionRecord[]> {
    const res = await this.#db.prepare('SELECT * FROM studio_submissions ORDER BY created_at DESC').all();
    return (res.results ?? []).map(mapSubmissionRow);
  }

  async getSubmissionById(id: string): Promise<StudioSubmissionRecord | null> {
    const row = await this.#db.prepare('SELECT * FROM studio_submissions WHERE id = ?').bind(id).first();
    return row ? mapSubmissionRow(row) : null;
  }

  async withdrawSubmission(id: string, userId: string): Promise<boolean> {
    const res = await this.#db
      .prepare("UPDATE studio_submissions SET status = 'withdrawn', updated_at = ? WHERE id = ? AND submitter_user_id = ?")
      .bind(new Date().toISOString(), id, userId)
      .run();
    return Number(res.meta?.changes ?? 0) === 1;
  }

  async rejectSubmission(id: string, reviewNote: string): Promise<boolean> {
    const res = await this.#db
      .prepare("UPDATE studio_submissions SET status = 'rejected', review_note = ?, updated_at = ? WHERE id = ?")
      .bind(reviewNote, new Date().toISOString(), id)
      .run();
    return Number(res.meta?.changes ?? 0) === 1;
  }

  async acceptSubmission(id: string, mergedDocId: string, mergedPrUrl: string | null): Promise<boolean> {
    const res = await this.#db
      .prepare("UPDATE studio_submissions SET status = 'accepted', merged_doc_id = ?, merged_pr_url = ?, updated_at = ? WHERE id = ?")
      .bind(mergedDocId, mergedPrUrl, new Date().toISOString(), id)
      .run();
    return Number(res.meta?.changes ?? 0) === 1;
  }
}

export class MemorySubmissionsStore implements StudioSubmissionsStore {
  readonly #submissions = new Map<string, StudioSubmissionRecord>();
  readonly #handshakes = new Map<string, {tokenValue: string; expiresAt: number}>();
  readonly #states = new Map<string, {codeVerifier: string; handshakeId: string | null; expiresAt: number}>();
  readonly #consumedJtis = new Set<string>();

  async putAtomicHandshake(handshakeId: string, tokenValue: string, ttlSec: number): Promise<void> {
    this.#handshakes.set(handshakeId, {tokenValue, expiresAt: Date.now() + ttlSec * 1000});
  }

  async consumeAtomicHandshake(handshakeId: string): Promise<string | null> {
    const entry = this.#handshakes.get(handshakeId);
    this.#handshakes.delete(handshakeId);
    if (!entry || entry.expiresAt <= Date.now()) return null;
    return entry.tokenValue;
  }

  async saveOAuthState(stateSha256: string, codeVerifier: string, handshakeId: string | null, ttlSec: number): Promise<void> {
    this.#states.set(stateSha256, {codeVerifier, handshakeId, expiresAt: Date.now() + ttlSec * 1000});
  }

  async consumeOAuthState(stateSha256: string): Promise<StudioOAuthStateRecord | null> {
    const entry = this.#states.get(stateSha256);
    this.#states.delete(stateSha256);
    if (!entry || entry.expiresAt <= Date.now()) return null;
    return {codeVerifier: entry.codeVerifier, handshakeId: entry.handshakeId};
  }

  async consumeBotApprovalJti(jti: string): Promise<boolean> {
    if (this.#consumedJtis.has(jti)) return false;
    this.#consumedJtis.add(jti);
    return true;
  }

  async createSubmission(
    input: Omit<StudioSubmissionRecord, 'status' | 'reviewNote' | 'mergedDocId' | 'mergedPrUrl'>,
  ): Promise<StudioSubmissionRecord> {
    const rec: StudioSubmissionRecord = {
      ...input,
      status: 'pending',
      reviewNote: null,
      mergedDocId: null,
      mergedPrUrl: null,
    };
    this.#submissions.set(rec.id, rec);
    return rec;
  }

  async listSubmissionsByUser(userId: string): Promise<StudioSubmissionRecord[]> {
    return Array.from(this.#submissions.values())
      .filter(s => s.submitterUserId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listAllSubmissions(): Promise<StudioSubmissionRecord[]> {
    return Array.from(this.#submissions.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getSubmissionById(id: string): Promise<StudioSubmissionRecord | null> {
    return this.#submissions.get(id) ?? null;
  }

  async withdrawSubmission(id: string, userId: string): Promise<boolean> {
    const rec = this.#submissions.get(id);
    if (!rec || rec.submitterUserId !== userId) return false;
    rec.status = 'withdrawn';
    rec.updatedAt = new Date().toISOString();
    return true;
  }

  async rejectSubmission(id: string, reviewNote: string): Promise<boolean> {
    const rec = this.#submissions.get(id);
    if (!rec) return false;
    rec.status = 'rejected';
    rec.reviewNote = reviewNote;
    rec.updatedAt = new Date().toISOString();
    return true;
  }

  async acceptSubmission(id: string, mergedDocId: string, mergedPrUrl: string | null): Promise<boolean> {
    const rec = this.#submissions.get(id);
    if (!rec) return false;
    rec.status = 'accepted';
    rec.mergedDocId = mergedDocId;
    rec.mergedPrUrl = mergedPrUrl;
    rec.updatedAt = new Date().toISOString();
    return true;
  }
}
