// scripts/authSmokeTest.js  (npm run test:auth)
// Logs in as every seed user over HTTP (like a real client) and checks the cells of
// docs/auth-tests.md. Prints ✓ / ✗ per cell and exits with code 1 if anything fails.
//
// Needs: the server running (npm run dev) on a freshly seeded DB (npm run db:seed).
// Target another server with: API_URL=http://localhost:4100/graphql npm run test:auth
// Everything it creates (posts, comments, likes, role changes, a signup) is undone at the end.
import jwt from 'jsonwebtoken';
import { like } from 'drizzle-orm';
import { env } from '../config/env.js';
import { db, closeDB } from '../config/db.js';
import { users } from '../models/schema.js';
import { JWT_ALGORITHM, JWT_ISSUER } from '../services/authService.js';

const API_URL = process.env.API_URL ?? `http://localhost:${env.PORT}/graphql`;
const PASSWORD = 'password123';
const SIGNUP_PREFIX = 'smoke-test-';

// ---- tiny GraphQL client -------------------------------------------------------------
async function gql(query, variables = {}, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(API_URL, { method: 'POST', headers, body: JSON.stringify({ query, variables }) });
  const body = await res.json();
  return { status: res.status, data: body.data, errors: body.errors, code: body.errors?.[0]?.extensions?.code };
}

// ---- assertions -----------------------------------------------------------------------
let passed = 0;
let failed = 0;
function check(label, ok, got) {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`  ${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${label}${ok ? '' : `   got: ${JSON.stringify(got).slice(0, 220)}`}`);
}
/** Expect an error code, or 'ok' (no errors). */
const expectCode = (label, result, expected) =>
  check(`${label} → ${expected}`, expected === 'ok' ? !result.errors : result.code === expected, result.errors ?? result.data);

// ---- who is who ------------------------------------------------------------------------
const PEOPLE = {
  anon: null,
  reader: 'meera@inkwell.dev', // READER
  owner: 'rohan@inkwell.dev', //  AUTHOR, owns p1 (published) and p8 (draft)
  other: 'kavya@inkwell.dev', //  AUTHOR, owns neither
  admin: 'asha@inkwell.dev', //   ADMIN
};
const COLS = Object.keys(PEOPLE);
const LOGIN = `mutation($e: String!, $p: String!) { login(email: $e, password: $p) { token user { id role } } }`;

const token = {};
const userId = {};
for (const col of COLS) {
  if (!PEOPLE[col]) continue;
  const r = await gql(LOGIN, { e: PEOPLE[col], p: PASSWORD });
  if (!r.data?.login) {
    console.error(`Cannot log in as ${PEOPLE[col]} at ${API_URL}: ${JSON.stringify(r.errors)}. Is the server running on a seeded DB?`);
    process.exit(1);
  }
  token[col] = r.data.login.token;
  userId[col] = r.data.login.user.id;
}

const OWN_POST = 'p1'; // Rohan, published
const OWN_DRAFT = 'p8'; // Rohan, draft

console.log(`\nAuth smoke test against ${API_URL}\n`);

// ---- 1. authentication ------------------------------------------------------------------
console.log('Authentication');
{
  const ok = await gql(LOGIN, { e: PEOPLE.owner, p: PASSWORD });
  check('login returns a JWT (header.payload.signature)', ok.data?.login.token.split('.').length === 3, ok);

  const wrongPw = await gql(LOGIN, { e: PEOPLE.owner, p: 'wrong-password' });
  const noUser = await gql(LOGIN, { e: 'nobody@inkwell.dev', p: PASSWORD });
  check(
    'wrong password and unknown email → identical UNAUTHENTICATED error',
    wrongPw.code === 'UNAUTHENTICATED' && JSON.stringify(wrongPw.errors?.[0].message) === JSON.stringify(noUser.errors?.[0].message),
    [wrongPw.errors, noUser.errors]
  );

  for (const col of COLS) {
    const r = await gql('{ me { id } }', {}, token[col]);
    const expected = col === 'anon' ? null : userId[col];
    check(`me as ${col} → ${expected ?? 'null (not an error)'}`, !r.errors && (r.data.me?.id ?? null) === expected, r);
  }

  const expired = jwt.sign({ sub: '2', role: 'AUTHOR', exp: Math.floor(Date.now() / 1000) - 60 }, env.JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    issuer: JWT_ISSUER,
  });
  const tampered = token.owner.slice(0, -2) + (token.owner.endsWith('AA') ? 'BB' : 'AA');
  const forged = jwt.sign({ sub: '1', role: 'ADMIN' }, 'not-the-real-secret-not-the-real-secret', { issuer: JWT_ISSUER });
  for (const [name, t] of [['expired', expired], ['tampered', tampered], ['forged (wrong secret)', forged], ['garbage', 'abc.def']]) {
    const r = await gql('{ me { id } posts(filter: { status: PUBLISHED }) { totalCount } }', {}, t);
    check(`${name} token → me null, public data still works`, !r.errors && r.data.me === null && r.data.posts.totalCount > 0, r);
  }

  const email = `${SIGNUP_PREFIX}${Date.now()}@inkwell.dev`;
  const SIGNUP = `mutation($i: SignupInput!) { signup(input: $i) { token user { role email } } }`;
  const s1 = await gql(SIGNUP, { i: { name: 'Smoke Test', email, password: 'longenough' } });
  check('signup → AUTHOR with own email visible', s1.data?.signup.user.role === 'AUTHOR' && s1.data.signup.user.email === email, s1);
  const s2 = await gql(SIGNUP, { i: { name: 'Smoke Again', email: email.toUpperCase(), password: 'longenough' } });
  expectCode('signup with the same email (different case)', s2, 'CONFLICT');
  const s3 = await gql(SIGNUP, { i: { name: 'X', email: 'not-an-email', password: 'short' } });
  check(
    'signup with bad input → BAD_USER_INPUT with fieldErrors name/email/password',
    s3.code === 'BAD_USER_INPUT' && ['name', 'email', 'password'].every((f) => s3.errors[0].extensions.fieldErrors?.[f]),
    s3.errors
  );
}

// ---- 2. reading: drafts + field-level email ----------------------------------------
console.log('\nVisibility (drafts never leak) and field-level email');
{
  const READ = `query($d: ID!) {
    post(id: $d) { id }
    node(id: $d) { id }
    user(id: "u2") { posts(first: 50) { edges { node { id } } } }
    search(term: "dataloader") { ... on Post { id } }
    posts(first: 50) { edges { node { id status } } }
    users { id email }
  }`;
  const canSeeDraft = { anon: false, reader: false, owner: true, other: false, admin: true };
  for (const col of COLS) {
    const r = await gql(READ, { d: OWN_DRAFT }, token[col]);
    if (r.errors) {
      check(`read as ${col}`, false, r.errors);
      continue;
    }
    const d = r.data;
    const sees = canSeeDraft[col];
    const paths = {
      'post(id)': d.post?.id === OWN_DRAFT,
      'node(id)': d.node?.id === OWN_DRAFT,
      'user.posts': d.user.posts.edges.some((e) => e.node.id === OWN_DRAFT),
      search: d.search.some((p) => p.id === OWN_DRAFT),
      posts: d.posts.edges.some((e) => e.node.id === OWN_DRAFT),
    };
    const wrong = Object.entries(paths).filter(([, seen]) => seen !== sees).map(([k]) => k);
    check(`${col}: draft ${OWN_DRAFT} ${sees ? 'visible' : 'hidden'} in post, node, user.posts, search, posts`, wrong.length === 0, { wrongPaths: wrong });

    const foreignDrafts = d.posts.edges.map((e) => e.node).filter((p) => p.status === 'DRAFT' && !(col === 'owner' || col === 'admin'));
    if (col === 'other' || col === 'anon' || col === 'reader') {
      check(`${col}: posts contains no drafts at all`, foreignDrafts.length === 0, foreignDrafts);
    }

    const visibleEmails = d.users.filter((u) => u.email !== null).map((u) => u.id);
    // admin: every user's email (including accounts created by this test's signup)
    const expected = col === 'anon' ? [] : col === 'admin' ? d.users.map((u) => u.id) : [userId[col]];
    const label = col === 'anon' ? 'all null' : col === 'admin' ? 'all emails' : `only ${userId[col]}`;
    check(`${col}: users { email } → ${label}`, JSON.stringify(visibleEmails) === JSON.stringify(expected), visibleEmails);
  }
}

// ---- 2b. admin-only offset list (step 9) ----------------------------------------------
console.log('\nadminUsers (@auth(requires: ADMIN))');
{
  const ADMIN_USERS = `{ adminUsers(page: 1, pageSize: 2) { total page pageSize items { id } } }`;
  const expected = { anon: 'UNAUTHENTICATED', reader: 'FORBIDDEN', owner: 'FORBIDDEN', other: 'FORBIDDEN', admin: 'ok' };
  for (const col of COLS) expectCode(`adminUsers as ${col}`, await gql(ADMIN_USERS, {}, token[col]), expected[col]);
}

// ---- 3. writing: role + ownership ------------------------------------------------------
console.log('\nMutations: @auth roles + ownership in services');
const created = []; // posts to delete at the end
{
  const CREATE = `mutation { createPost(input: { title: "Smoke test post", body: "x" }) { id } }`;
  const expected = { anon: 'UNAUTHENTICATED', reader: 'FORBIDDEN', owner: 'ok', other: 'ok', admin: 'ok' };
  for (const col of COLS) {
    const r = await gql(CREATE, {}, token[col]);
    expectCode(`createPost as ${col}`, r, expected[col]);
    if (r.data?.createPost) created.push([col, r.data.createPost.id]);
  }

  const UPDATE = `mutation($id: ID!) { updatePost(id: $id, input: { title: "Why GraphQL?" }) { id title } }`;
  const onPublished = { anon: 'UNAUTHENTICATED', reader: 'FORBIDDEN', owner: 'ok', other: 'FORBIDDEN', admin: 'ok' };
  const onDraft = { anon: 'UNAUTHENTICATED', reader: 'FORBIDDEN', owner: 'ok', other: 'NOT_FOUND', admin: 'ok' };
  for (const col of COLS) expectCode(`updatePost(${OWN_POST}, Rohan's published) as ${col}`, await gql(UPDATE, { id: OWN_POST }, token[col]), onPublished[col]);
  // Writes back the seed title, so the test leaves the data unchanged.
  const UPDATE_DRAFT = `mutation($id: ID!) { updatePost(id: $id, input: { title: "Draft: DataLoader deep dive" }) { id } }`;
  for (const col of COLS) expectCode(`updatePost(${OWN_DRAFT}, Rohan's draft) as ${col}`, await gql(UPDATE_DRAFT, { id: OWN_DRAFT }, token[col]), onDraft[col]);

  // deletePost: each column tries to delete a post the OWNER just created, once
  // PUBLISHED (others can see it → FORBIDDEN) and once as a DRAFT (others can't even
  // see it → NOT_FOUND, which doesn't reveal that the draft exists).
  const DELETE = `mutation($id: ID!) { deletePost(id: $id) { success } }`;
  const CREATE_AS = (status) => `mutation { createPost(input: { title: "Smoke test post", body: "x", status: ${status} }) { id } }`;
  const del = {
    PUBLISHED: { anon: 'UNAUTHENTICATED', reader: 'FORBIDDEN', other: 'FORBIDDEN', admin: 'ok', owner: 'ok' },
    DRAFT: { anon: 'UNAUTHENTICATED', reader: 'FORBIDDEN', other: 'NOT_FOUND', admin: 'ok', owner: 'ok' },
  };
  for (const status of ['PUBLISHED', 'DRAFT']) {
    for (const col of ['anon', 'reader', 'other', 'admin', 'owner']) {
      const victim = (await gql(CREATE_AS(status), {}, token.owner)).data.createPost.id;
      const r = await gql(DELETE, { id: victim }, token[col]);
      expectCode(`deletePost(Rohan's ${status.toLowerCase()} post) as ${col}`, r, del[status][col]);
      if (r.errors) created.push(['owner', victim]);
    }
  }

  const COMMENT = `mutation($p: ID!) { addComment(input: { postId: $p, body: "smoke" }) { id } }`;
  const onPub = { anon: 'UNAUTHENTICATED', reader: 'ok', owner: 'ok', other: 'ok', admin: 'ok' };
  const onDraftC = { anon: 'UNAUTHENTICATED', reader: 'NOT_FOUND', owner: 'ok', other: 'NOT_FOUND', admin: 'ok' };
  const toDelete = [];
  for (const col of COLS) {
    const a = await gql(COMMENT, { p: OWN_POST }, token[col]);
    expectCode(`addComment on ${OWN_POST} as ${col}`, a, onPub[col]);
    const b = await gql(COMMENT, { p: OWN_DRAFT }, token[col]);
    expectCode(`addComment on ${OWN_DRAFT} (draft) as ${col}`, b, onDraftC[col]);
    for (const x of [a, b]) if (x.data?.addComment) toDelete.push(x.data.addComment.id);
  }

  // deleteComment: a fresh comment by MEERA on ROHAN's post, per column.
  const DEL_C = `mutation($id: ID!) { deleteComment(id: $id) { success } }`;
  const delC = { anon: 'UNAUTHENTICATED', other: 'FORBIDDEN', reader: 'ok', owner: 'ok', admin: 'ok' };
  for (const col of ['anon', 'other', 'reader', 'owner', 'admin']) {
    const c = (await gql(COMMENT, { p: OWN_POST }, token.reader)).data.addComment.id;
    const r = await gql(DEL_C, { id: c }, token[col]);
    const who = { reader: 'comment author', owner: 'post author', admin: 'admin' }[col] ?? col;
    expectCode(`deleteComment(Meera's comment on Rohan's post) as ${who}`, r, delC[col]);
    if (r.errors) toDelete.push(c);
  }
  for (const id of toDelete) await gql(DEL_C, { id }, token.admin);

  const LIKE = `mutation { toggleLike(postId: "${OWN_POST}") { likeCount likedByMe } }`;
  for (const col of COLS) {
    const first = await gql(LIKE, {}, token[col]);
    if (col === 'anon') {
      expectCode('toggleLike as anon', first, 'UNAUTHENTICATED');
      continue;
    }
    const second = await gql(LIKE, {}, token[col]);
    check(
      `toggleLike twice as ${col} → likedByMe flips and count returns`,
      !first.errors && !second.errors &&
        first.data.toggleLike.likedByMe !== second.data.toggleLike.likedByMe &&
        Math.abs(first.data.toggleLike.likeCount - second.data.toggleLike.likeCount) === 1,
      [first, second]
    );
  }

  const ROLE = `mutation($u: ID!, $r: Role!) { setUserRole(userId: $u, role: $r) { id role } }`;
  const roleExp = { anon: 'UNAUTHENTICATED', reader: 'FORBIDDEN', owner: 'FORBIDDEN', other: 'FORBIDDEN', admin: 'ok' };
  for (const col of COLS) expectCode(`setUserRole(u3 → AUTHOR) as ${col}`, await gql(ROLE, { u: 'u3', r: 'AUTHOR' }, token[col]), roleExp[col]);
  // The promotion takes effect immediately with Meera's OLD token (role is read from the DB):
  const meeraCreates = await gql(CREATE, {}, token.reader);
  expectCode('Meera (now AUTHOR, same old token) createPost', meeraCreates, 'ok');
  if (meeraCreates.data?.createPost) created.push(['reader', meeraCreates.data.createPost.id]);
  expectCode('setUserRole(u3 → READER) as admin (restore)', await gql(ROLE, { u: 'u3', r: 'READER' }, token.admin), 'ok');
  expectCode('setUserRole on yourself as admin', await gql(ROLE, { u: 'u1', r: 'READER' }, token.admin), 'FORBIDDEN');
}

// ---- cleanup ------------------------------------------------------------------------------
for (const [, id] of created) await gql(`mutation { deletePost(id: "${id}") { success } }`, {}, token.admin);
await db.delete(users).where(like(users.email, `${SIGNUP_PREFIX}%`)); // signup test accounts
await closeDB();

console.log(`\n${failed === 0 ? '\x1b[32m' : '\x1b[31m'}${passed} passed, ${failed} failed\x1b[0m`);
process.exitCode = failed === 0 ? 0 : 1;
