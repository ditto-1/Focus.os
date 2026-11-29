import assert from 'node:assert';
import {
  SKY_ORDER,
  STUDY_ROOM_THEMES,
  STUDY_ROOM_THEME_MAP,
  isValidStudyRoomTheme,
} from '../src/data/studyRoomThemes';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { users, userCompanionData } from '../src/db/schema';
import {
  getUserCompanionData,
  saveUserCompanionData,
} from '../src/db/repository';
import { testDb, closeTestDb } from './helpers/testDb';
import { StudyRoomThemeId } from '../src/types';

console.log('🧪 Starting FOCUS.OS Study Room Themes Test Suite...\n');

let testsPassed = 0;
let testsTotal = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  testsTotal++;
  try {
    await fn();
    testsPassed++;
    console.log(`  ✅ PASS: ${name}`);
  } catch (err: any) {
    console.error(`  ❌ FAIL: ${name}`);
    console.error(`     Error: ${err.message || err}`);
    if (err.cause) console.error(`    Database cause:`, err.cause);
    if (err.stack) {
      console.error(err.stack.split('\n').slice(1, 4).join('\n'));
    }
  }
}

function parsePercent(value: string): number {
  assert.ok(value.endsWith('%'), `Expected percentage string, got "${value}"`);
  const num = Number.parseFloat(value.slice(0, -1));
  assert.ok(Number.isFinite(num), `Invalid percentage number "${value}"`);
  return num;
}

async function main() {
  await runTest('Test 1: All 5 distinct Study Room themes are registered cleanly', () => {
    const expectedIds: StudyRoomThemeId[] = [
      'cozy_loft',
      'rainy_cafe',
      'greenhouse',
      'arcane_library',
      'space_observatory',
    ];

    assert.strictEqual(STUDY_ROOM_THEMES.length, 5, 'Must define exactly 5 study room themes');
    assert.deepStrictEqual(
      STUDY_ROOM_THEMES.map((t) => t.id),
      expectedIds,
      'Theme IDs match the 5 expected themes in order'
    );

    const uniqueNames = new Set(STUDY_ROOM_THEMES.map((t) => t.name));
    assert.strictEqual(uniqueNames.size, 5, 'Every theme must have a unique display name');

    for (const theme of STUDY_ROOM_THEMES) {
      assert.strictEqual(STUDY_ROOM_THEME_MAP[theme.id]?.id, theme.id, `Lookup map matches ${theme.id}`);
    }
  });

  await runTest('Test 2: isValidStudyRoomTheme validates valid IDs and rejects invalid values', () => {
    for (const theme of STUDY_ROOM_THEMES) {
      assert.strictEqual(isValidStudyRoomTheme(theme.id), true);
    }
    assert.strictEqual(isValidStudyRoomTheme('invalid_room'), false);
    assert.strictEqual(isValidStudyRoomTheme(''), false);
    assert.strictEqual(isValidStudyRoomTheme(null), false);
    assert.strictEqual(isValidStudyRoomTheme(undefined), false);
  });

  await runTest('Test 3: Every theme defines bounded interactive hotspots, 5 study notes, and scene renderer', () => {
    for (const theme of STUDY_ROOM_THEMES) {
      const petLeft = parsePercent(theme.hotspots.pet.left);
      const petTop = parsePercent(theme.hotspots.pet.top);
      assert.ok(petLeft >= 5 && petLeft <= 95, `${theme.id} pet.left within bounds`);
      assert.ok(petTop >= 5 && petTop <= 95, `${theme.id} pet.top within bounds`);

      const boxKeys = ['window', 'vinyl', 'notebook', 'drink', 'lamp'] as const;
      for (const key of boxKeys) {
        const rect = theme.hotspots[key];
        const left = parsePercent(rect.left);
        const top = parsePercent(rect.top);
        const width = parsePercent(rect.width);
        const height = parsePercent(rect.height);
        assert.ok(left >= 0 && left + width <= 100.5, `${theme.id} ${key} horizontal bounds valid`);
        assert.ok(top >= 0 && top + height <= 100.5, `${theme.id} ${key} vertical bounds valid`);
        assert.ok(width >= 4 && height >= 4, `${theme.id} ${key} hit area reasonably sized`);
      }

      assert.strictEqual(theme.labels.notes.length, 5, `${theme.id} includes 5 study notes`);
      for (const sky of SKY_ORDER) {
        assert.ok(theme.labels.skyButtonLabels[sky].length > 0, `${theme.id} sky label present for ${sky}`);
        assert.ok(theme.labels.skyShiftToast(sky).length > 0, `${theme.id} sky toast present for ${sky}`);
      }
      assert.strictEqual(typeof theme.renderScene, 'function', `${theme.id} has renderScene function`);
    }
  });

  await runTest('Test 4: PostgreSQL persists and validates studyRoomTheme in companion state', async () => {
    const userId = randomUUID();
    const now = Date.now();

    try {
      await testDb.insert(users).values({
        uid: userId,
        username: `themeuser_${userId.replace(/-/g, '').slice(0, 12)}`,
        name: 'Theme Tester',
        email: `themeuser_${userId}@focus.test`,
        createdAt: now,
        updatedAt: now,
      });

      // An invalid initial theme falls back to cozy_loft.
      await saveUserCompanionData(
        userId,
        {
          availableMinutes: 45,
          pet: {
            id: 'sprout',
            name: 'Sprout',
            level: 2,
            exp: 10,
            maxExp: 100,
            mood: 'happy',
            berriesAvailable: 1,
            berriesFed: 1,
          },
          activityLog: [],
          scratchpad: 'Notes',
          archiveRetention: 'week',
          studyRoomTheme: 'not_a_real_theme',
          milestoneDeadlines: [],
        },
        testDb
      );

      const defaultLoaded = await getUserCompanionData(userId, testDb);
      assert.strictEqual(
        defaultLoaded?.studyRoomTheme,
        'cozy_loft',
        'Unknown initial theme defaults to cozy_loft'
      );

      // A valid theme update persists correctly.
      await saveUserCompanionData(
        userId,
        { studyRoomTheme: 'arcane_library' },
        testDb
      );

      const loaded = await getUserCompanionData(userId, testDb);
      assert.ok(loaded, 'Companion data should be returned');
      assert.strictEqual(
        loaded.studyRoomTheme,
        'arcane_library',
        'Selected studyRoomTheme round-trips'
      );

      // An invalid subsequent theme preserves the existing valid theme.
      await saveUserCompanionData(
        userId,
        { studyRoomTheme: 'still_not_a_real_theme' },
        testDb
      );

      const preservedLoaded = await getUserCompanionData(userId, testDb);
      assert.strictEqual(
        preservedLoaded?.studyRoomTheme,
        'arcane_library',
        'Invalid update preserves existing valid studyRoomTheme'
      );
    } finally {
      // Delete only the user created by this test.
      await testDb
        .delete(userCompanionData)
        .where(eq(userCompanionData.userId, userId));

      await testDb.delete(users).where(eq(users.uid, userId));
    }
  });


  console.log(`\n========================================`);
  console.log(`Study Room Themes Test Summary: ${testsPassed} / ${testsTotal} PASSED`);
  console.log(`========================================\n`);

  if (testsPassed !== testsTotal) {
    process.exit(1);
  }
}

main()
  .catch((error) => {
    console.error('Study Room Themes test suite failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeTestDb();
  });
