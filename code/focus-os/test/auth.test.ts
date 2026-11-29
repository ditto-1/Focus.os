
import assert from 'node:assert';
import crypto from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';

import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashSessionToken,
  validateRegistrationInput,
  validateLoginInput,
  validateUsernameFormat,
  createPasswordUser,
  createDbSession,
  validateDbSession,
  deleteDbSession,
  isUsernameAvailable,
} from '../src/db/users';

import {
  getUserTasks,
  saveAllUserTasks,
} from '../src/db/repository';

import { testDb, closeTestDb } from './helpers/testDb';
import { users } from '../src/db/schema';

import {
  validateEmailFormat,
  verifyEmailDomainExists,
} from '../server/emailValidation';

async function runAuthSecurityTests() {
  console.log('🧪 Starting FOCUS.OS Comprehensive Authentication Security Audit Test Suite...\n');

  // =========================================================================
  // Test 1: Password hashing and verification
  // =========================================================================
  console.log('Test 1: Asynchronous crypto.scrypt password hashing and verification');

  const password = 'StrongPassword!2026';
  const { salt, hash } = await hashPassword(password);

  assert.strictEqual(typeof salt, 'string');
  assert.strictEqual(salt.length, 32);
  assert.strictEqual(typeof hash, 'string');
  assert.strictEqual(hash.length, 128);

  assert.strictEqual(await verifyPassword(password, salt, hash), true);

  console.log('  ✅ PASS: Password hashing and verification');

  // =========================================================================
  // Test 2: Incorrect password rejection
  // =========================================================================
  console.log('Test 2: Verification rejection of incorrect passwords');

  assert.strictEqual(await verifyPassword('WrongPassword!2026', salt, hash), false);
  assert.strictEqual(await verifyPassword('strongpassword!2026', salt, hash), false);
  assert.strictEqual(await verifyPassword('', salt, hash), false);
  assert.strictEqual(await verifyPassword(password, salt, 'badhashhex'), false);

  console.log('  ✅ PASS: Incorrect passwords and corrupted hashes rejected');

  // =========================================================================
  // Test 3: Unique salts
  // =========================================================================
  console.log('Test 3: Unique cryptographically random salts');

  const run1 = await hashPassword('IdenticalPassword123!');
  const run2 = await hashPassword('IdenticalPassword123!');

  assert.notStrictEqual(run1.salt, run2.salt);
  assert.notStrictEqual(run1.hash, run2.hash);

  console.log('  ✅ PASS: Unique salts generated');

  // =========================================================================
  // Test 4: Session token generation and hashing
  // =========================================================================
  console.log('Test 4: Session token generation and SHA-256 hashing');

  const tokenA = generateSessionToken();
  const tokenB = generateSessionToken();

  assert.strictEqual(tokenA.length, 64);
  assert.strictEqual(tokenB.length, 64);
  assert.notStrictEqual(tokenA, tokenB);

  const hashedA = hashSessionToken(tokenA);
  const hashedB = hashSessionToken(tokenB);

  assert.strictEqual(hashedA.length, 64);
  assert.notStrictEqual(tokenA, hashedA);
  assert.notStrictEqual(hashedA, hashedB);
  assert.strictEqual(
    hashedA,
    crypto.createHash('sha256').update(tokenA).digest('hex')
  );

  console.log('  ✅ PASS: Session token entropy and SHA-256 hashing');

  // =========================================================================
  // Test 5: Password and registration validation
  // =========================================================================
  console.log('Test 5: Password policy and registration/login validation');

  const shortPassResult = validateRegistrationInput({
    username: 'validuser',
    email: 'valid@gmail.com',
    password: 'short77',
    name: 'Valid Name',
  });

  assert.strictEqual(shortPassResult.valid, false);
  assert.ok(shortPassResult.errors.password.includes('8 characters'));

  const validPassResult = validateRegistrationInput({
    username: 'validuser',
    email: 'valid@gmail.com',
    password: 'Valid8Ch',
    name: 'Valid Name',
  });

  assert.strictEqual(validPassResult.valid, true);

  const shortLoginResult = validateLoginInput({
    identifier: 'validuser',
    password: 'short77',
  });

  assert.strictEqual(shortLoginResult.valid, false);
  assert.ok(shortLoginResult.errors.password.includes('8 characters'));

  const validLoginResult = validateLoginInput({
    identifier: 'validuser',
    password: 'Valid8Ch',
  });

  assert.strictEqual(validLoginResult.valid, true);

  console.log('  ✅ PASS: Password minimum length and input validation');

  // =========================================================================
  // Test 6: PostgreSQL session lifecycle
  // =========================================================================
  console.log('Test 6: PostgreSQL session lifecycle');

  const sessionUser = await createPasswordUser(
    {
      username: `testpilot_${randomUUID().slice(0, 8)}`,
      name: 'Test Pilot',
      email: `pilot_${randomUUID().slice(0, 8)}@focus.test`,
      password: 'SuperSecurePassword!123',
      studyMajor: 'Cognitive Science',
      dailyGoalMinutes: 45,
    },
    testDb
  );

  try {
    const session = await createDbSession(
      sessionUser.id,
      'FOCUS.OS-Audit-Agent',
      7,
      testDb
    );

    const validatedUser = await validateDbSession(session.token, testDb);

    assert.ok(validatedUser, 'Valid token must resolve to a user');
    assert.strictEqual(validatedUser.id, sessionUser.id);
    assert.strictEqual(validatedUser.username, sessionUser.username);

    assert.strictEqual(await validateDbSession('', testDb), null);
    assert.strictEqual(
      await validateDbSession('invalid-bearer-token-12345', testDb),
      null
    );

    await deleteDbSession(session.token, testDb);

    assert.strictEqual(
      await validateDbSession(session.token, testDb),
      null
    );

    const expiredSession = await createDbSession(
      sessionUser.id,
      'Agent',
      -1,
      testDb
    );

    assert.strictEqual(
      await validateDbSession(expiredSession.token, testDb),
      null
    );

    console.log('  ✅ PASS: PostgreSQL session creation, validation, revocation, and expiration');
  } finally {
    await testDb.delete(users).where(eq(users.uid, sessionUser.id));
  }

  // =========================================================================
  // Test 7: PostgreSQL multi-user data isolation
  // =========================================================================
  console.log('Test 7: PostgreSQL user-level data isolation');

  const userA = await createPasswordUser(
    {
      username: `alpha_${randomUUID().slice(0, 8)}`,
      name: 'User Alpha',
      email: `alpha_${randomUUID().slice(0, 8)}@focus.test`,
      password: 'PasswordAlpha!2026',
    },
    testDb
  );

  try {
    const userB = await createPasswordUser(
      {
        username: `bravo_${randomUUID().slice(0, 8)}`,
        name: 'User Bravo',
        email: `bravo_${randomUUID().slice(0, 8)}@focus.test`,
        password: 'PasswordBravo!2026',
      },
      testDb
    );

    try {
      const taskAlpha = {
        id: 'task-alpha-1',
        title: 'User Alpha Private Task',
        priority: 'urgent',
        estimatedMinutes: 30,
        subtasks: [
          {
            id: 'sub-alpha-1',
            title: 'Alpha subtask',
            estimatedMinutes: 10,
            completed: false,
          },
        ],
      };

      const taskBravo = {
        id: 'task-bravo-1',
        title: 'User Bravo Private Task',
        priority: 'high',
        estimatedMinutes: 20,
        subtasks: [
          {
            id: 'sub-bravo-1',
            title: 'Bravo subtask',
            estimatedMinutes: 10,
            completed: false,
          },
        ],
      };

      await saveAllUserTasks(userA.id, [taskAlpha], testDb);
      await saveAllUserTasks(userB.id, [taskBravo], testDb);

      const tasksA = await getUserTasks(userA.id, testDb);
      assert.strictEqual(tasksA.length, 1);
      assert.strictEqual(tasksA[0].id, 'task-alpha-1');
      assert.strictEqual(tasksA[0].title, 'User Alpha Private Task');

      const tasksB = await getUserTasks(userB.id, testDb);
      assert.strictEqual(tasksB.length, 1);
      assert.strictEqual(tasksB[0].id, 'task-bravo-1');

      // User B attempts to overwrite User A's task.
      await saveAllUserTasks(
        userB.id,
        [
          taskBravo,
          {
            id: 'task-alpha-1',
            title: 'Hacked by Bravo',
            priority: 'low',
          },
        ],
        testDb
      );

      const verifyAlphaTasks = await getUserTasks(userA.id, testDb);
      assert.strictEqual(verifyAlphaTasks.length, 1);
      assert.strictEqual(
        verifyAlphaTasks[0].title,
        'User Alpha Private Task'
      );

      const verifyBravoTasks = await getUserTasks(userB.id, testDb);
      assert.strictEqual(verifyBravoTasks.length, 1);
      assert.strictEqual(verifyBravoTasks[0].id, 'task-bravo-1');

      // User B attempts to delete User A's task.
      await saveAllUserTasks(userB.id, [taskBravo], testDb);

      const tasksAfterFailedDelete = await getUserTasks(userA.id, testDb);

      assert.strictEqual(tasksAfterFailedDelete.length, 1);
      assert.strictEqual(
        tasksAfterFailedDelete[0].title,
        'User Alpha Private Task'
      );

      console.log('  ✅ PASS: PostgreSQL user isolation and task ownership');
    } finally {
      await testDb.delete(users).where(eq(users.uid, userB.id));
    }
  } finally {
    await testDb.delete(users).where(eq(users.uid, userA.id));
  }

  // =========================================================================
  // Test 8: PostgreSQL unique constraints and username availability
  // =========================================================================
  console.log('Test 8: PostgreSQL unique constraints and username availability');

  const uniqueSuffix = randomUUID().slice(0, 8);
  const existingUsername = `pilot_${uniqueSuffix}`;

  const existingUser = await createPasswordUser(
    {
      username: existingUsername,
      name: 'Existing Pilot',
      email: `existing_${uniqueSuffix}@focus.test`,
      password: 'ExistingPassword!2026',
    },
    testDb
  );

  try {
    let duplicateCaught = false;

    try {
      await createPasswordUser(
        {
          username: existingUsername,
          name: 'Imposter Pilot',
          email: `duplicate_${uniqueSuffix}@focus.test`,
          password: 'AnotherPassword!123',
        },
        testDb
      );
    } catch (err: any) {
      duplicateCaught = true;
      const dbError = err?.cause ?? err;

      assert.strictEqual(
        dbError.code,
        '23505',
        'PostgreSQL duplicate username must raise unique_violation'
      );

      assert.strictEqual(
        dbError.constraint,
        'users_username_unique',
        'The username unique constraint must be responsible'
      );
    }

    assert.strictEqual(
      duplicateCaught,
      true,
      'Duplicate username must trigger a database constraint'
    );

    assert.strictEqual(
      await isUsernameAvailable(existingUsername.toUpperCase(), testDb),
      false,
      'Existing username must be unavailable case-insensitively'
    );

    assert.strictEqual(
      await isUsernameAvailable(`fresh_${uniqueSuffix}`, testDb),
      true,
      'Unused username must be available'
    );

    assert.ok(
      validateUsernameFormat('ab') !== null,
      'Username under 3 characters must fail'
    );

    assert.strictEqual(
      validateUsernameFormat('fresh_pilot-2'),
      null,
      'Valid username must pass format validation'
    );

    console.log('  ✅ PASS: PostgreSQL uniqueness constraints and username availability');
  } finally {
    await testDb.delete(users).where(eq(users.uid, existingUser.id));
  }

  // =========================================================================
  // Test 9: Email validation and DNS verification
  // =========================================================================
  console.log('Test 9: Email format, disposable/placeholder blocking, typo hints, and DNS MX verification');

  assert.strictEqual(validateEmailFormat('').valid, false);
  assert.strictEqual(validateEmailFormat('not-an-email').valid, false);
  assert.strictEqual(validateEmailFormat('a..b@gmail.com').valid, false);
  assert.strictEqual(validateEmailFormat('user@mailinator.com').valid, false);
  assert.strictEqual(validateEmailFormat('user@example.com').valid, false);
  assert.strictEqual(validateEmailFormat('user@study.local').valid, false);

  const typoRes = validateEmailFormat('alex@gamil.com');

  assert.strictEqual(typoRes.valid, false);
  assert.strictEqual(typoRes.suggestion, 'alex@gmail.com');

  const regBadEmail = validateRegistrationInput({
    username: 'validuser2',
    email: 'fake@mailinator.com',
    password: 'ValidPassword123',
    name: 'Valid User',
  });

  assert.strictEqual(regBadEmail.valid, false);
  assert.ok(regBadEmail.errors.email);

  const realDomainRes = await verifyEmailDomainExists('student@gmail.com');
  assert.strictEqual(realDomainRes.valid, true);

  const fakeDomainRes = await verifyEmailDomainExists(
    'user@definitely-not-a-real-domain-xyz98765.com'
  );

  if (fakeDomainRes.dnsVerified) {
    assert.strictEqual(fakeDomainRes.valid, false);
  }

  console.log('  ✅ PASS: Email syntax, disposable domains, typo hints, and DNS checks');

  console.log('\n=================================================================');
  console.log('All 9 Authentication & Authorization Security Tests Passed!');
  console.log('=================================================================\n');
}

runAuthSecurityTests()
  .catch((err) => {
    console.error('Audit test suite failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeTestDb();
  });
