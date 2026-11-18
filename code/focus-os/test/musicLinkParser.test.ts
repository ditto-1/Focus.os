import assert from 'node:assert';
import { parseMusicLink, buildCustomStationFromLink, extractSpotifyUri } from '../src/utils/musicLinkParser';
import { CURATED_MUSIC_STATIONS } from '../src/data/initialData';

console.log('🧪 Starting FOCUS.OS Music Link Detection Test Suite...\n');

let testsPassed = 0;
let testsTotal = 0;

function runTest(name: string, fn: () => void) {
  testsTotal++;
  try {
    fn();
    testsPassed++;
    console.log(`  ✅ PASS: ${name}`);
  } catch (err: any) {
    console.error(`  ❌ FAIL: ${name}`);
    console.error(`     Error: ${err.message || err}`);
  }
}

runTest('Detects Spotify playlist URL and strips tracking params', () => {
  const parsed = parseMusicLink('https://open.spotify.com/playlist/37i9dQZF1DXdLEN7aqioXM?si=12345abc');
  assert.ok(parsed);
  assert.strictEqual(parsed.service, 'spotify');
  assert.strictEqual(parsed.entityType, 'Playlist');
  assert.strictEqual(parsed.spotifyUri, 'spotify:playlist:37i9dQZF1DXdLEN7aqioXM');
  assert.strictEqual(
    parsed.embedSrc,
    'https://open.spotify.com/embed/playlist/37i9dQZF1DXdLEN7aqioXM?utm_source=generator&theme=0'
  );
  assert.strictEqual(parsed.externalUrl, 'https://open.spotify.com/playlist/37i9dQZF1DXdLEN7aqioXM');
});

runTest('Detects Spotify intl-localized track URLs and URI syntax', () => {
  const intl = parseMusicLink('https://open.spotify.com/intl-en/track/4uLU6hMCjMI75M1A2tKUQC');
  assert.ok(intl);
  assert.strictEqual(intl.service, 'spotify');
  assert.strictEqual(intl.entityType, 'Track');
  assert.strictEqual(intl.spotifyUri, 'spotify:track:4uLU6hMCjMI75M1A2tKUQC');
  assert.strictEqual(
    intl.embedSrc,
    'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC?utm_source=generator&theme=0'
  );

  const uri = parseMusicLink('spotify:album:1DFixLWuPkv3KT3TnV35m3');
  assert.ok(uri);
  assert.strictEqual(uri.service, 'spotify');
  assert.strictEqual(uri.entityType, 'Album');
  assert.strictEqual(uri.spotifyUri, 'spotify:album:1DFixLWuPkv3KT3TnV35m3');
});

runTest('Extracts Spotify URI from curated Spotify stations', () => {
  assert.strictEqual(CURATED_MUSIC_STATIONS.length, 2);
  const spStation = CURATED_MUSIC_STATIONS.find((s) => s.id === 'sp-lofi');
  assert.ok(spStation);
  assert.strictEqual(extractSpotifyUri(spStation), 'spotify:playlist:0vvXsWCC9xrXsKd4FyS8kM');
  const deepFocus = CURATED_MUSIC_STATIONS.find((s) => s.id === 'sp-deepfocus');
  assert.ok(deepFocus);
  assert.strictEqual(extractSpotifyUri(deepFocus), 'spotify:playlist:37i9dQZF1DWZeKCadgRdKQ');

  const parsedApple = parseMusicLink('https://music.apple.com/us/playlist/pure-focus/pl.u-mJy81N4CNV369');
  assert.ok(parsedApple);
  const amStation = buildCustomStationFromLink(parsedApple);
  assert.strictEqual(extractSpotifyUri(amStation), null);
});

runTest('Detects Apple Music URL and extracts readable title from slug', () => {
  const parsed = parseMusicLink('https://music.apple.com/us/playlist/pure-focus/pl.u-mJy81N4CNV369');
  assert.ok(parsed);
  assert.strictEqual(parsed.service, 'applemusic');
  assert.strictEqual(parsed.entityType, 'Playlist');
  assert.strictEqual(parsed.title, 'Pure Focus');
  assert.strictEqual(
    parsed.embedSrc,
    'https://embed.music.apple.com/us/playlist/pure-focus/pl.u-mJy81N4CNV369'
  );
  assert.strictEqual(
    parsed.externalUrl,
    'https://music.apple.com/us/playlist/pure-focus/pl.u-mJy81N4CNV369'
  );
});

runTest('Rejects unsupported URLs cleanly', () => {
  assert.strictEqual(parseMusicLink('https://example.com/something'), null);
  assert.strictEqual(parseMusicLink('not a url'), null);
  assert.strictEqual(parseMusicLink(''), null);
});

runTest('Builds custom vinyl crate station from parsed link', () => {
  const parsed = parseMusicLink('https://music.apple.com/us/album/late-night-coding/123456789');
  assert.ok(parsed);
  const station = buildCustomStationFromLink(parsed, 'Study Mix');
  assert.strictEqual(station.name, 'Study Mix');
  assert.strictEqual(station.service, 'applemusic');
  assert.strictEqual(station.isCustom, true);
});

console.log(`\nMusic Link Parser Test Summary: ${testsPassed} / ${testsTotal} PASSED\n`);
if (testsPassed !== testsTotal) process.exit(1);
