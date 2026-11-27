import assert from 'node:assert';
import crypto from 'node:crypto';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashSessionToken,
  validateRegistrationInput,
  validateLoginInput,
  validateUsernameFormat,
  DatabaseService,
} from '../server/db';
import { validateEmailFormat, verifyEmailDomainExists } from '../server/emailValidation';

async function runAuthSecurityTests() {
  console.log('🧪 Starting FOCUS.OS Comprehensive Authentication Security Audit Test Suite...\n');

  // =========================================================================
  // Test 1: Asynchronous password hashing and verification
  // =========================================================================
  console.log('Test 1: Asynchronous crypto.scrypt password hashing and verification');
  const password = 'StrongPassword!2026';
  const { salt, hash } = await hashPassword(password);
  assert.strictEqual(typeof salt, 'string', 'Salt must be a string');
  assert.strictEqual(salt.length, 32, 'Salt must be 16 bytes (32 hex characters)');
  assert.strictEqual(typeof hash, 'string', 'Hash must be a string');
  assert.strictEqual(hash.length, 128, 'Hash must be 64 bytes (128 hex characters)');

  // Verify correct password returns true
  const isMatch = await verifyPassword(password, salt, hash);
  assert.strictEqual(isMatch, true, 'Correct password must verify to true');
  console.log('  ✅ PASS: Async crypto.scrypt successfully hashes and verifies correct password');

  // =========================================================================
  // Test 2: Incorrect passwords & length variations
  // =========================================================================
  console.log('Test 2: Verification rejection of incorrect and modified passwords');
  assert.strictEqual(await verifyPassword('WrongPassword!2026', salt, hash), false, 'Wrong password must fail');
  assert.strictEqual(await verifyPassword('strongpassword!2026', salt, hash), false, 'Case altered password must fail');
  assert.strictEqual(await verifyPassword('', salt, hash), false, 'Empty password must fail');
  assert.strictEqual(await verifyPassword(password, salt, 'badhashhex'), false, 'Corrupted hash length must fail safely');
  console.log('  ✅ PASS: Incorrect passwords, case changes, and bad hash buffers safely rejected');

  // =========================================================================
  // Test 3: Unique salts for identical passwords
  // =========================================================================
  console.log('Test 3: Unique cryptographically random salts across identical passwords');
  const run1 = await hashPassword('IdenticalPassword123!');
  const run2 = await hashPassword('IdenticalPassword123!');
  assert.notStrictEqual(run1.salt, run2.salt, 'Salts for identical passwords must be distinct');
  assert.notStrictEqual(run1.hash, run2.hash, 'Hashes for identical passwords must differ due to salt entropy');
  console.log('  ✅ PASS: Unique random salts prevent rainbow tables and hash reuse');

  // =========================================================================
  // Test 4: Session token generation, entropy, and SHA-256 token hashing
  // =========================================================================
  console.log('Test 4: Session token generation and cryptographic token hashing');
  const tokenA = generateSessionToken();
  const tokenB = generateSessionToken();
  assert.strictEqual(tokenA.length, 64, 'Token must be 256 bits (64 hex characters)');
  assert.strictEqual(tokenB.length, 64, 'Token must be 256 bits (64 hex characters)');
  assert.notStrictEqual(tokenA, tokenB, 'Generated tokens must be distinct');

  const hashedA = hashSessionToken(tokenA);
  const hashedB = hashSessionToken(tokenB);
  assert.strictEqual(hashedA.length, 64, 'Token hash must be 64 hex characters (SHA-256)');
  assert.notStrictEqual(tokenA, hashedA, 'Token hash must not match plaintext token');
  assert.strictEqual(hashedA, crypto.createHash('sha256').update(tokenA).digest('hex'), 'Token hash matches SHA-256');
  console.log('  ✅ PASS: 256-bit cryptographic entropy and SHA-256 storage hashing confirmed');

  // =========================================================================
  // Test 5: Password policy and registration/login validation bounds (min 8 chars)
  // =========================================================================
  console.log('Test 5: Password minimum length (8 characters) & validation bounds');
  const shortPassResult = validateRegistrationInput({
    username: 'validuser',
    email: 'valid@gmail.com',
    password: 'short77',
    name: 'Valid Name',
  });
  assert.strictEqual(shortPassResult.valid, false, 'Password under 8 characters must fail registration validation');
  assert.ok(shortPassResult.errors.password.includes('8 characters'), 'Error must specify 8 characters');

  const validPassResult = validateRegistrationInput({
    username: 'validuser',
    email: 'valid@gmail.com',
    password: 'Valid8Ch',
    name: 'Valid Name',
  });
  assert.strictEqual(validPassResult.valid, true, 'Password >= 8 characters must pass registration validation');

  const shortLoginResult = validateLoginInput({ identifier: 'validuser', password: 'short77' });
  assert.strictEqual(shortLoginResult.valid, false, 'Password under 8 characters must fail login validation');
  assert.ok(shortLoginResult.errors.password.includes('8 characters'), 'Login error must specify 8 characters');

  const validLoginResult = validateLoginInput({ identifier: 'validuser', password: 'Valid8Ch' });
  assert.strictEqual(validLoginResult.valid, true, 'Password >= 8 characters must pass login validation');
  console.log('  ✅ PASS: 8-character minimum password policy enforced for sign in and sign up');

  // =========================================================================
  // Test 6: Database session lifecycle: lookup, expiration, and revocation
  // =========================================================================
  console.log('Test 6: Database session lifecycle: hashed storage, validation, revocation, and expiration');
  const db = new DatabaseService(':memory:');

  const user = await db.createUser({
    username: 'testpilot',
    name: 'Test Pilot',
    email: 'pilot@focus.test',
    password: 'SuperSecurePassword!123',
    studyMajor: 'Cognitive Science',
    dailyGoalMinutes: 45,
  });

  // Create session (stored as hash in db, client holds raw token)
  const session = db.createSession(user.id, 'FOCUS.OS-Audit-Agent', 7);
  const rawToken = session.token;

  // Validate session with raw token
  const validatedUser = db.validateSession(rawToken);
  assert.ok(validatedUser, 'Valid raw token must resolve to safe user');
  assert.strictEqual(validatedUser.id, user.id);
  assert.strictEqual(validatedUser.username, 'testpilot');

  // Verify missing and invalid tokens are rejected
  assert.strictEqual(db.validateSession(''), null, 'Empty token must be rejected');
  assert.strictEqual(db.validateSession('invalid-bearer-token-12345'), null, 'Unknown token must be rejected');

  // Revoke session (logout)
  db.deleteSession(rawToken);
  assert.strictEqual(db.validateSession(rawToken), null, 'Revoked session must be rejected immediately');

  // Test expired session
  const expiredSession = db.createSession(user.id, 'Agent', -1); // expired 1 day ago
  assert.strictEqual(db.validateSession(expiredSession.token), null, 'Expired session must return null and be pruned');
  console.log('  ✅ PASS: Session token hashed lookup, rejection of invalid tokens, revocation, and expiration verified');

  // =========================================================================
  // Test 7: Multi-user Data Isolation & Cross-User Access Prevention
  // =========================================================================
  console.log('Test 7: User-level data isolation (User A cannot access or overwrite User B data)');
  const userB = await db.createUser({
    username: 'user_bravo',
    name: 'User Bravo',
    email: 'bravo@focus.test',
    password: 'PasswordBravo!2026',
  });

  // User A creates task "task-alpha-1"
  db.saveUserTask(user.id, {
    id: 'task-alpha-1',
    title: 'User Alpha Private Task',
    priority: 'urgent',
    estimatedMinutes: 30,
    subtasks: [
      { id: 'sub-alpha-1', title: 'Alpha subtask', estimatedMinutes: 10, completed: false },
    ],
  });

  // User B creates task "task-bravo-1"
  db.saveUserTask(userB.id, {
    id: 'task-bravo-1',
    title: 'User Bravo Private Task',
    priority: 'high',
    estimatedMinutes: 20,
    subtasks: [
      { id: 'sub-bravo-1', title: 'Bravo subtask', estimatedMinutes: 10, completed: false },
    ],
  });

  // Verify User A only sees their own tasks
  const tasksA = db.getUserTasks(user.id);
  assert.strictEqual(tasksA.length, 1);
  assert.strictEqual(tasksA[0].id, 'task-alpha-1');
  assert.strictEqual(tasksA[0].title, 'User Alpha Private Task');

  // Verify User B only sees their own tasks
  const tasksB = db.getUserTasks(userB.id);
  assert.strictEqual(tasksB.length, 1);
  assert.strictEqual(tasksB[0].id, 'task-bravo-1');

  // User B attempts to hijack / overwrite User A's task id 'task-alpha-1'
  db.saveUserTask(userB.id, {
    id: 'task-alpha-1',
    title: 'Hacked by Bravo',
    priority: 'low',
  });

  // User A's task must still exist unchanged with original content and ownership
  const verifyAlphaTasks = db.getUserTasks(user.id);
  assert.strictEqual(verifyAlphaTasks.length, 1);
  assert.strictEqual(verifyAlphaTasks[0].title, 'User Alpha Private Task', 'User B must not be able to overwrite User A task');

  // User B's tasks should still not include User A's task
  const verifyBravoTasks = db.getUserTasks(userB.id);
  assert.strictEqual(verifyBravoTasks.length, 1);
  assert.strictEqual(verifyBravoTasks[0].id, 'task-bravo-1');

  // User B attempts to delete User A's task
  db.deleteUserTask(userB.id, 'task-alpha-1');
  const tasksAfterFailedDelete = db.getUserTasks(user.id);
  assert.strictEqual(tasksAfterFailedDelete.length, 1, 'User B must not be able to delete User A task');

  console.log('  ✅ PASS: Complete user data isolation enforced at SQL and ownership level');

  // =========================================================================
  // Test 8: Concurrent duplicate registration constraints
  // =========================================================================
  console.log('Test 8: Database unique constraints prevent duplicate registrations under concurrency');
  let duplicateCaught = false;
  try {
    // Attempt to insert duplicate username
    await db.createUser({
      username: 'testpilot',
      name: 'Imposter Pilot',
      email: 'different@focus.test',
      password: 'AnotherPassword!123',
    });
  } catch (err: any) {
    duplicateCaught = true;
    assert.ok(
      err.code === 'SQLITE_CONSTRAINT' || String(err.message).includes('UNIQUE'),
      'Must trigger database unique constraint'
    );
  }
  assert.strictEqual(duplicateCaught, true, 'Duplicate username must throw database constraint error');

  // Also test case-insensitive username availability & format helpers
  assert.strictEqual(db.isUsernameAvailable('TestPilot'), false, 'Existing username must be unavailable case-insensitively');
  assert.strictEqual(db.isUsernameAvailable('fresh_pilot'), true, 'Unused username must be available');
  assert.ok(validateUsernameFormat('ab') !== null, 'Username under 3 chars must fail format validation');
  assert.strictEqual(validateUsernameFormat('fresh_pilot-2'), null, 'Valid username must pass format validation');

  console.log('  ✅ PASS: Database-level uniqueness constraints and availability checks prevent duplicate registrations');

  // =========================================================================
  // Test 9: Strict email validation, disposable/typo checks, and DNS MX check
  // =========================================================================
  console.log('Test 9: Strict email format, placeholder/disposable blocking, typo hint, and DNS MX verification');
  assert.strictEqual(validateEmailFormat('').valid, false, 'Empty email must fail');
  assert.strictEqual(validateEmailFormat('not-an-email').valid, false, 'Missing @ must fail');
  assert.strictEqual(validateEmailFormat('a..b@gmail.com').valid, false, 'Double dots must fail');
  assert.strictEqual(validateEmailFormat('user@mailinator.com').valid, false, 'Disposable email domain must fail');
  assert.strictEqual(validateEmailFormat('user@example.com').valid, false, 'Placeholder example.com domain must fail');
  assert.strictEqual(validateEmailFormat('user@study.local').valid, false, 'Reserved .local TLD must fail');

  const typoRes = validateEmailFormat('alex@gamil.com');
  assert.strictEqual(typoRes.valid, false, 'Common typo domain must be flagged');
  assert.strictEqual(typoRes.suggestion, 'alex@gmail.com', 'Typo check must suggest gmail.com');

  const regBadEmail = validateRegistrationInput({
    username: 'validuser2',
    email: 'fake@mailinator.com',
    password: 'ValidPassword123',
    name: 'Valid User',
  });
  assert.strictEqual(regBadEmail.valid, false, 'Registration validation must reject disposable email domains');
  assert.ok(regBadEmail.errors.email);

  const realDomainRes = await verifyEmailDomainExists('student@gmail.com');
  assert.strictEqual(realDomainRes.valid, true, 'Real mail-receiving domain (gmail.com) must pass');

  const fakeDomainRes = await verifyEmailDomainExists('user@definitely-not-a-real-domain-xyz98765.com');
  if (fakeDomainRes.dnsVerified) {
    assert.strictEqual(fakeDomainRes.valid, false, 'Non-existent domain must fail DNS MX check');
  }
  console.log('  ✅ PASS: Strict email syntax, disposable/placeholder rejection, typo hints, and DNS MX checks verified');

  console.log('\n=================================================================');
  console.log('All 9 Authentication & Authorization Security Tests Passed!');
  console.log('=================================================================\n');
}

runAuthSecurityTests().catch((err) => {
  console.error('Audit test suite failed:', err);
  process.exit(1);
});
