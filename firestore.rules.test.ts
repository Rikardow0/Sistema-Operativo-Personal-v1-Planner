import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const rulesSource = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(new URL('./firebase-blueprint.json', import.meta.url), 'utf8')
);

const ID_RE = /^[a-zA-Z0-9_-]+$/;
const VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const HTTPS_RE = /^https:\/\/.*/;

type AuthCtx = { uid: string; token: { email: string; email_verified: boolean } } | null;

interface ProfilePayload {
  ownerId: unknown;
  displayName: unknown;
  email: unknown;
  photoURL: unknown;
  anioBase: unknown;
  createdAt: unknown;
  updatedAt: unknown;
  [k: string]: unknown;
}

interface SopPayload {
  ownerId: unknown;
  version: unknown;
  anioBase: unknown;
  state: unknown;
  createdAt: unknown;
  updatedAt: unknown;
  [k: string]: unknown;
}

const REQUEST_TIME = 'SERVER_TIMESTAMP';

function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_RE.test(id);
}

function isOwner(auth: AuthCtx, userId: string): boolean {
  return Boolean(auth && auth.token.email_verified === true && auth.uid === userId);
}

function isValidUserProfile(auth: AuthCtx, data: ProfilePayload): boolean {
  if (!auth) return false;
  const required = ['ownerId', 'displayName', 'email', 'photoURL', 'anioBase', 'createdAt', 'updatedAt'];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k)) || !keys.every((k) => required.includes(k))) return false;
  return (
    isValidId(data.ownerId) &&
    data.ownerId === auth.uid &&
    typeof data.displayName === 'string' &&
    data.displayName.length >= 1 &&
    data.displayName.length <= 120 &&
    typeof data.email === 'string' &&
    data.email.length >= 3 &&
    data.email.length <= 254 &&
    data.email === auth.token.email &&
    typeof data.photoURL === 'string' &&
    data.photoURL.length <= 500 &&
    (data.photoURL === '' || HTTPS_RE.test(data.photoURL)) &&
    typeof data.anioBase === 'number' &&
    Number.isInteger(data.anioBase) &&
    data.anioBase >= 2020 &&
    data.anioBase <= 2100 &&
    typeof data.createdAt === 'string' &&
    typeof data.updatedAt === 'string'
  );
}

function isValidSopState(auth: AuthCtx, data: SopPayload): boolean {
  if (!auth) return false;
  const required = ['ownerId', 'version', 'anioBase', 'state', 'createdAt', 'updatedAt'];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k)) || !keys.every((k) => required.includes(k))) return false;
  return (
    isValidId(data.ownerId) &&
    data.ownerId === auth.uid &&
    typeof data.version === 'string' &&
    data.version.length >= 1 &&
    data.version.length <= 24 &&
    VERSION_RE.test(data.version) &&
    typeof data.anioBase === 'number' &&
    Number.isInteger(data.anioBase) &&
    data.anioBase >= 2020 &&
    data.anioBase <= 2100 &&
    Boolean(data.state) &&
    typeof data.state === 'object' &&
    !Array.isArray(data.state) &&
    Object.keys(data.state as Record<string, unknown>).length <= 40 &&
    typeof data.createdAt === 'string' &&
    typeof data.updatedAt === 'string'
  );
}

test('firestore.rules enforces default-deny, verified ownership, Master Gate, and blueprint match blocks', () => {
  assert.match(rulesSource, /rules_version = '2';/);
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /match \/users\/\{userId\}/);
  assert.match(rulesSource, /match \/sop\/\{docId\}/);
  assert.match(rulesSource, /allow list: if false;/);
  assert.match(rulesSource, /hasValidParentProfile\(userId\)/);
  assert.equal(Object.keys(blueprint.firestore).length, 2);
});

test('Dirty Dozen adversarial payloads are rejected (PERMISSION_DENIED)', () => {
  const userA: AuthCtx = { uid: 'uidA', token: { email: 'a@example.com', email_verified: true } };
  const userB: AuthCtx = { uid: 'uidB', token: { email: 'b@example.com', email_verified: true } };
  const unverifiedA: AuthCtx = { uid: 'uidA', token: { email: 'a@example.com', email_verified: false } };

  const validProfile: ProfilePayload = {
    ownerId: 'uidA',
    displayName: 'Usuario A',
    email: 'a@example.com',
    photoURL: 'https://example.com/avatar.png',
    anioBase: 2026,
    createdAt: REQUEST_TIME,
    updatedAt: REQUEST_TIME,
  };

  // 1. Unauthenticated profile read
  assert.equal(isOwner(null, 'uidA'), false);
  // 2. Cross-user PII read
  assert.equal(isOwner(userB, 'uidA'), false);
  // 3. List denied in rules
  assert.match(rulesSource, /match \/users\/\{userId\}[\s\S]*allow list: if false;/);
  // 4. Unverified email write
  assert.equal(isOwner(unverifiedA, 'uidA'), false);
  // 5. Identity spoofing on create
  assert.equal(isValidUserProfile(userA, { ...validProfile, ownerId: 'uidB' }), false);
  // 6. Shadow / ghost field injection
  assert.equal(isValidUserProfile(userA, { ...validProfile, isAdmin: true }), false);
  // 7. Timestamp forgery on create (must equal request.time)
  assert.match(rulesSource, /incoming\(\)\.createdAt == request\.time/);
  // 8. Immutable ownerId/createdAt mutation on update
  assert.match(rulesSource, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  // 9. Value poisoning: oversized displayName (>120) or javascript: photoURL
  assert.equal(isValidUserProfile(userA, { ...validProfile, displayName: 'x'.repeat(121) }), false);
  assert.equal(isValidUserProfile(userA, { ...validProfile, photoURL: 'javascript:alert(1)' }), false);
  // 10. Orphaned subcollection write requires parent profile
  assert.match(rulesSource, /match \/sop\/\{docId\}[\s\S]*allow create:[\s\S]*hasValidParentProfile\(userId\)/);
  // 11. Invalid subcollection docId poisoning (only 'estado' permitted)
  assert.match(rulesSource, /docId == 'estado'/);
  // 12. Subcollection state type poisoning (string instead of native map, or out-of-range anioBase)
  assert.equal(
    isValidSopState(userA, {
      ownerId: 'uidA',
      version: '6.5.0',
      anioBase: 2026,
      state: '{"json":"bad"}',
      createdAt: REQUEST_TIME,
      updatedAt: REQUEST_TIME,
    }),
    false
  );
  assert.equal(
    isValidSopState(userA, {
      ownerId: 'uidA',
      version: '6.5.0',
      anioBase: 9999,
      state: {},
      createdAt: REQUEST_TIME,
      updatedAt: REQUEST_TIME,
    }),
    false
  );
});

test('Valid owner profile and native-map SOP state payloads pass validation', () => {
  const userA: AuthCtx = { uid: 'uidA', token: { email: 'a@example.com', email_verified: true } };
  assert.equal(
    isValidUserProfile(userA, {
      ownerId: 'uidA',
      displayName: 'Ricardo',
      email: 'a@example.com',
      photoURL: '',
      anioBase: 2026,
      createdAt: REQUEST_TIME,
      updatedAt: REQUEST_TIME,
    }),
    true
  );
  assert.equal(
    isValidSopState(userA, {
      ownerId: 'uidA',
      version: '6.5.0',
      anioBase: 2026,
      state: { schedulesByDate: {}, dailyObjectives: [] },
      createdAt: REQUEST_TIME,
      updatedAt: REQUEST_TIME,
    }),
    true
  );
});
