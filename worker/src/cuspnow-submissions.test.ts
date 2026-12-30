import assert from 'node:assert/strict';
import test from 'node:test';
import {createStudioApp} from './app.ts';
import type {RepoGateway, RepoStateSnapshot} from './github.ts';
import {CUSPNOW_SESSION_TTL_SECONDS, sealSession, unsealSession} from './session.ts';
import {sha256Hex} from './submissions-store.ts';

function b64u(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createMockEd25519Issuer() {
  const pair = (await crypto.subtle.generateKey({name: 'Ed25519'}, true, ['sign', 'verify'])) as CryptoKeyPair;
  const pubJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  const kid = 'kid-studio-test';

  async function signJwt(payload: Record<string, unknown>, typ = 'JWT'): Promise<string> {
    const h = b64u(new TextEncoder().encode(JSON.stringify({alg: 'EdDSA', typ, kid})));
    const p = b64u(new TextEncoder().encode(JSON.stringify(payload)));
    const sig = new Uint8Array(
      await crypto.subtle.sign({name: 'Ed25519'}, pair.privateKey, new TextEncoder().encode(`${h}.${p}`)),
    );
    return `${h}.${p}.${b64u(sig)}`;
  }

  return {
    kid,
    jwks: {keys: [{kty: 'OKP', crv: 'Ed25519', x: pubJwk.x!, kid, use: 'sig', alg: 'EdDSA'}]},
    signJwt,
  };
}

function createStubGateway(): {gateway: RepoGateway; commits: Array<{paths: string[]; treeJson?: string; docContent?: string}>} {
  const commits: Array<{paths: string[]; treeJson?: string; docContent?: string}> = [];
  const state: RepoStateSnapshot = {
    headSha: 'abc1234',
    tree: {
      id: 'root',
      parentId: null,
      children: [
        {id: 'home', title: '首页', kind: 'home', route: '/'},
        {
          id: 'start',
          title: '开始',
          kind: 'section',
          children: [{id: 'prompt-guide', title: 'Prompt 手册', kind: 'group', pages: [{doc: 'start/first-task'}]}],
        },
      ],
    } as unknown as RepoStateSnapshot['tree'],
    streams: {
      version: 1,
      streams: [
        {
          id: 'walker',
          name: 'Walker',
          origin: 'https://www.iwalk.pro',
          manifestUrl: 'https://www.iwalk.pro/.well-known/river.json',
          postUrlTemplate: 'https://www.iwalk.pro/posts/{slug}',
          defaultFormat: 'portable-markdown/v1',
          trustLevel: 'reviewed',
          addedAt: '2026-12-01',
        },
      ],
    },
    docs: [{docId: 'start/first-task', ext: '.md', title: 'First Task', hasMdxComponents: false}],
    recentRuns: [],
  };

  const gateway: RepoGateway = {
    async getUserAndPermissions() {
      return {login: 'AdgaiWalker', avatarUrl: '', canPush: true};
    },
    async getRepoState() {
      return state;
    },
    async getDoc() {
      return null;
    },
    async commitOrPr(_token, _canPush, _login, change) {
      const treeFile = change.upsert?.find(u => u.path === 'content/goodloop-tree.json');
      const docFile = change.upsert?.find(u => u.path.startsWith('docs/'));
      commits.push({
        paths: (change.upsert ?? []).map(u => u.path),
        treeJson: treeFile?.content,
        docContent: docFile?.content,
      });
      return {mode: 'commit', commitSha: 'def5678', checksUrl: 'https://github.com/checks'};
    },
  };

  return {gateway, commits};
}

test('CuspNow contributor OAuth uses 15-minute TTL, supports submit/withdraw/reject/accept as native doc, and enforces Bot approval ticket', async () => {
  const issuer = 'https://id.cuspnow.com';
  const secret = 'test-studio-secret-at-least-32-bytes-long';
  const mockIdp = await createMockEd25519Issuer();
  const {gateway, commits} = createStubGateway();

  const nowSec = Math.floor(Date.now() / 1000);
  const humanAccessJwt = await mockIdp.signJwt({
    iss: issuer,
    sub: 'usr_alice',
    aud: 'goodloop-studio',
    handle: 'alice',
    display_name: 'Alice',
    stream_origin: null,
    trust_level: 1,
    actor_type: 'human',
    iat: nowSec,
    exp: nowSec + 900,
  });

  const app = createStudioApp({
    gateway,
    envOverride: {
      STUDIO_ORIGIN: 'https://studio.goodloop.si',
      SESSION_SECRET: secret,
      CUSPNOW_ISSUER: issuer,
      CUSPNOW_CLIENT_ID: 'goodloop-studio',
      GITHUB_REPO_OWNER: 'AdgaiWalker',
    },
    fetchImpl: async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/.well-known/jwks.json')) {
        return new Response(JSON.stringify(mockIdp.jwks), {status: 200});
      }
      if (url.endsWith('/oauth/token')) {
        return new Response(JSON.stringify({access_token: humanAccessJwt}), {status: 200});
      }
      return new Response('not found', {status: 404});
    },
  });

  // 1. Start CuspNow OAuth with handshake
  const handshakeId = 'a'.repeat(64);
  const startRes = await app.request(`/api/auth/cuspnow/start?handshake=${handshakeId}`);
  assert.equal(startRes.status, 302);
  const authorizeUrl = new URL(startRes.headers.get('location')!);
  assert.equal(authorizeUrl.origin, issuer);
  const state = authorizeUrl.searchParams.get('state')!;

  // 2. Callback exchanges token & seals 15-minute session
  const cbRes = await app.request(`/api/auth/cuspnow/callback?code=fake-code&state=${encodeURIComponent(state)}`);
  assert.equal(cbRes.status, 200);

  // 3. Handshake is strictly single-use
  const hs1 = await app.request(`/api/auth/handshake?id=${handshakeId}`);
  assert.equal(hs1.status, 200);
  const {token: contributorToken} = (await hs1.json()) as {token: string};
  const hs2 = await app.request(`/api/auth/handshake?id=${handshakeId}`);
  assert.equal(hs2.status, 404);

  // Verify 15-minute TTL on CuspNow session (P0-5)
  const unsealed = await unsealSession(contributorToken, secret);
  assert.ok(unsealed);
  assert.equal(unsealed.authProvider, 'cuspnow');
  assert.equal(unsealed.canPush, false);
  assert.ok(unsealed.exp - nowSec <= CUSPNOW_SESSION_TTL_SECONDS + 5);

  // 4. GET /api/auth/me returns 200 for CuspNow contributor with canPush: false
  const meRes = await app.request('/api/auth/me', {headers: {Authorization: `Bearer ${contributorToken}`}});
  assert.equal(meRes.status, 200);
  const meJson = (await meRes.json()) as {authProvider: string; canPush: boolean; handle: string};
  assert.equal(meJson.authProvider, 'cuspnow');
  assert.equal(meJson.canPush, false);
  assert.equal(meJson.handle, 'alice');

  // 5. Submit 3 items: A (reject), B (accept as native doc), C (withdraw)
  const submit = async (title: string, body: string) => {
    const r = await app.request('/api/submissions', {
      method: 'POST',
      headers: {Authorization: `Bearer ${contributorToken}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({title, portableMarkdown: body, targetGroupId: 'prompt-guide', sourcePublic: true}),
    });
    assert.equal(r.status, 201);
    return (await r.json()) as {id: string};
  };
  const subA = await submit('稿件 A 待退回', '这是用于测试站长退回说明的正文内容。');
  const subB = await submit('无博客普通用户稿件 B', '这是没有独立博客的普通用户投稿正文内容。');
  const subC = await submit('作者自助撤回稿件 C', '这是测试作者撤回 confirm 拦截的正文内容。');

  // Withdraw without confirm: true -> 400
  const badWithdraw = await app.request(`/api/submissions/${subC.id}/withdraw`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${contributorToken}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({}),
  });
  assert.equal(badWithdraw.status, 400);

  // Withdraw with confirm: true -> 200
  const okWithdraw = await app.request(`/api/submissions/${subC.id}/withdraw`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${contributorToken}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({confirm: true}),
  });
  assert.equal(okWithdraw.status, 200);

  // 6. Owner rejects A and accepts B (without invalid source in goodloop-tree.json!)
  const ownerToken = await sealSession(
    {login: 'AdgaiWalker', avatarUrl: '', accessToken: 'gh-owner-token', canPush: true, authProvider: 'github'},
    secret,
  );
  const rejectRes = await app.request(`/api/admin/submissions/${subA.id}/reject`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({confirm: true, reason: '缺少可复现验收步骤'}),
  });
  assert.equal(rejectRes.status, 200);

  const acceptRes = await app.request(`/api/admin/submissions/${subB.id}/accept`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({confirm: true, docId: 'start/community-tip-b', groupId: 'prompt-guide'}),
  });
  assert.equal(acceptRes.status, 200);
  assert.equal(commits.length, 1);
  assert.ok(commits[0]!.docContent?.includes('author_handle: "alice"'));
  assert.ok(commits[0]!.treeJson?.includes('"doc": "start/community-tip-b"'));
  // Must NOT write a broken unregistered `source` field for a blog-less contributor (P0-6)
  assert.ok(!commits[0]!.treeJson?.includes('"source":'));

  // 7. Bot submission requires valid single-use Ed25519 approval ticket (INV-05)
  const botJwt = await mockIdp.signJwt({
    iss: issuer,
    sub: 'usr_alice',
    aud: 'goodloop-studio',
    handle: 'alice',
    actor_type: 'bot',
    bot_id: 'bot_writer',
    owner_sub: 'usr_alice',
    iat: nowSec,
    exp: nowSec + 900,
  });
  const botMarkdown = 'Bot 生成并待审批的方法论正文内容。';
  const botBlocked = await app.request('/api/submissions', {
    method: 'POST',
    headers: {Authorization: `Bearer ${botJwt}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({title: 'Bot 投稿测试', portableMarkdown: botMarkdown}),
  });
  assert.equal(botBlocked.status, 403);

  const payloadSha = `sha256:${await sha256Hex(botMarkdown)}`;
  const approvalTicket = await mockIdp.signJwt(
    {
      iss: issuer,
      sub: 'bot_writer',
      aud: 'goodloop-studio',
      owner_sub: 'usr_alice',
      bot_id: 'bot_writer',
      approval_id: 'apr_1',
      risk_category: 'public_publish',
      payload_sha256: payloadSha,
      iat: nowSec,
      exp: nowSec + 300,
      jti: 'jti_studio_bot_1',
    },
    'bot-approval+jwt',
  );

  const botAllowed = await app.request('/api/submissions', {
    method: 'POST',
    headers: {Authorization: `Bearer ${botJwt}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({title: 'Bot 已批投稿', portableMarkdown: botMarkdown, approvalToken: approvalTicket}),
  });
  assert.equal(botAllowed.status, 201);

  // Replay of same approval ticket -> 403
  const botReplay = await app.request('/api/submissions', {
    method: 'POST',
    headers: {Authorization: `Bearer ${botJwt}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({title: 'Bot 重放投稿', portableMarkdown: botMarkdown, approvalToken: approvalTicket}),
  });
  assert.equal(botReplay.status, 403);
});
