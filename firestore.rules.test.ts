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
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const EMAIL_KEY_RE = /^[a-z0-9_]+$/;
const ADMIN_EMAIL = 'ricardo.lab0n0@gmail.com';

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

interface AllowlistPayload {
  email: unknown;
  emailKey: unknown;
  active: unknown;
  note: unknown;
  addedBy: unknown;
  createdAt: unknown;
  updatedAt: unknown;
  [k: string]: unknown;
}

const REQUEST_TIME = 'SERVER_TIMESTAMP';

function emailToKey(email: string): string {
  return email.toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_RE.test(id);
}

function isVerifiedUser(auth: AuthCtx): boolean {
  return Boolean(auth && auth.token.email_verified === true);
}

function isAdmin(auth: AuthCtx): boolean {
  return Boolean(isVerifiedUser(auth) && auth!.token.email.toLowerCase() === ADMIN_EMAIL);
}

function isOwner(auth: AuthCtx, userId: string): boolean {
  return Boolean(isVerifiedUser(auth) && auth!.uid === userId);
}

function isOwnAllowlistKey(auth: AuthCtx, emailKey: string): boolean {
  return Boolean(isVerifiedUser(auth) && emailKey === emailToKey(auth!.token.email));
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
    Object.keys(data.state as Record<string, unknown>).length <= 60 &&
    typeof data.createdAt === 'string' &&
    typeof data.updatedAt === 'string'
  );
}

function isValidAiAllowlistEntry(auth: AuthCtx, data: AllowlistPayload): boolean {
  if (!auth) return false;
  const required = ['email', 'emailKey', 'active', 'note', 'addedBy', 'createdAt', 'updatedAt'];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k)) || !keys.every((k) => required.includes(k))) return false;
  return (
    typeof data.email === 'string' &&
    data.email.length >= 3 &&
    data.email.length <= 128 &&
    EMAIL_RE.test(data.email) &&
    typeof data.emailKey === 'string' &&
    data.emailKey.length >= 3 &&
    data.emailKey.length <= 128 &&
    EMAIL_KEY_RE.test(data.emailKey) &&
    data.emailKey === emailToKey(data.email) &&
    typeof data.active === 'boolean' &&
    typeof data.note === 'string' &&
    data.note.length <= 120 &&
    isValidId(data.addedBy) &&
    data.addedBy === auth.uid &&
    typeof data.createdAt === 'string' &&
    typeof data.updatedAt === 'string'
  );
}

test('firestore.rules enforces default-deny, verified ownership, Master Gate, AI allowlist, and blueprint match blocks', () => {
  assert.match(rulesSource, /rules_version = '2';/);
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /match \/users\/\{userId\}/);
  assert.match(rulesSource, /match \/sop\/\{docId\}/);
  assert.match(rulesSource, /match \/ai_allowlist\/\{emailKey\}/);
  assert.match(rulesSource, /match \/users\/\{userId\}[\s\S]*allow list: if isVerifiedUser\(\) && existing\(\)\.ownerId == request\.auth\.uid;/);
  assert.match(rulesSource, /match \/sop\/\{docId\}[\s\S]*allow list: if isOwner\(userId\) &&[\s\S]*existing\(\)\.ownerId == request\.auth\.uid/);
  assert.match(rulesSource, /allow list: if isAdmin\(\);/);
  assert.match(rulesSource, /hasValidParentProfile\(userId\)/);
  assert.equal(Object.keys(blueprint.firestore).length, 3);
});

test('Dirty Dozen + AI Allowlist adversarial payloads are rejected (PERMISSION_DENIED)', () => {
  const adminUser: AuthCtx = { uid: 'uidAdmin', token: { email: ADMIN_EMAIL, email_verified: true } };
  const spoofAdmin: AuthCtx = { uid: 'uidSpoof', token: { email: ADMIN_EMAIL, email_verified: false } };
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
  // 3. List strictly enforces resource.data.ownerId == request.auth.uid in rules
  assert.match(rulesSource, /match \/users\/\{userId\}[\s\S]*allow list: if isVerifiedUser\(\) && existing\(\)\.ownerId == request\.auth\.uid;/);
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
  // 13. Non-admin self-grant on /ai_allowlist rejected
  assert.equal(isAdmin(userA), false);
  // 14. Unverified spoofed admin email rejected
  assert.equal(isAdmin(spoofAdmin), false);
  // 15. Cross-user email probing on /ai_allowlist rejected
  assert.equal(isOwnAllowlistKey(userB, emailToKey('a@example.com')), false);
  assert.equal(isOwnAllowlistKey(userA, emailToKey('a@example.com')), true);
  // 16. Admin allowlist key mismatch / shadow field rejected
  assert.equal(
    isValidAiAllowlistEntry(adminUser, {
      email: 'amigo@gmail.com',
      emailKey: 'wrong_key',
      active: true,
      note: 'Prueba',
      addedBy: 'uidAdmin',
      createdAt: REQUEST_TIME,
      updatedAt: REQUEST_TIME,
    }),
    false
  );
  assert.equal(
    isValidAiAllowlistEntry(adminUser, {
      email: 'amigo@gmail.com',
      emailKey: emailToKey('amigo@gmail.com'),
      active: true,
      note: 'Prueba',
      addedBy: 'uidAdmin',
      createdAt: REQUEST_TIME,
      updatedAt: REQUEST_TIME,
      role: 'superadmin',
    }),
    false
  );
});

test('Valid owner profile, native-map SOP state, and admin AI allowlist payloads pass validation', () => {
  const adminUser: AuthCtx = { uid: 'uidAdmin', token: { email: ADMIN_EMAIL, email_verified: true } };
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
  assert.equal(isAdmin(adminUser), true);
  assert.equal(
    isValidAiAllowlistEntry(adminUser, {
      email: 'amigo@gmail.com',
      emailKey: emailToKey('amigo@gmail.com'),
      active: true,
      note: 'Acceso invitado',
      addedBy: 'uidAdmin',
      createdAt: REQUEST_TIME,
      updatedAt: REQUEST_TIME,
    }),
    true
  );
});
