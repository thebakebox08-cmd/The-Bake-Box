import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAKE_PICTURE_TTL_SECONDS,
  cakePictureObjectPath,
  isExpiredCakePicture,
  sanitizeUploadSessionId,
  validateCakePictureUpload,
} from './workerCakePicture.js';

const SESSION = '5c1f0a2e-7b4a-4f43-9f8e-2d1c3b4a5e6f';

test('cake picture upload validates session and JPEG file', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

  assert.equal(sanitizeUploadSessionId(SESSION), SESSION);
  assert.equal(sanitizeUploadSessionId('../../orders'), null);
  assert.deepEqual(
    validateCakePictureUpload({
      sessionId: SESSION,
      contentType: 'image/jpeg',
      bytes: jpeg,
    }),
    { ok: true, sessionId: SESSION }
  );
  assert.equal(
    validateCakePictureUpload({
      sessionId: SESSION,
      contentType: 'image/png',
      bytes: jpeg,
    }).ok,
    false
  );
  assert.equal(
    validateCakePictureUpload({
      sessionId: SESSION,
      contentType: 'image/jpeg',
      bytes: new Uint8Array([1, 2, 3, 4]),
    }).ok,
    false
  );
});

test('cake picture object names expire exactly 24 hours after upload', () => {
  const now = Date.UTC(2026, 11, 15, 10, 0, 0);
  const path = cakePictureObjectPath(SESSION, now);
  const createdAt = Date.parse('2026-12-15T10:00:00Z');

  assert.equal(path, `references/${SESSION}-${now}.jpg`);
  assert.equal(isExpiredCakePicture(path, createdAt + (CAKE_PICTURE_TTL_SECONDS - 1) * 1000), false);
  assert.equal(isExpiredCakePicture(path, createdAt + CAKE_PICTURE_TTL_SECONDS * 1000), true);
  assert.equal(isExpiredCakePicture('references/other-file.jpg', createdAt + 48 * 3600 * 1000), false);
});
