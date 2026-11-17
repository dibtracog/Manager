import { describe, it, expect } from 'vitest';
import { classifyMicError, detectPlatform, micUnblockSteps } from './micPermission.js';

const err = (name, message = '') => Object.assign(new Error(message), { name });

describe('classifyMicError', () => {
  it('tells blocked, dismissed, missing and busy microphones apart', () => {
    expect(classifyMicError(err('NotAllowedError', 'Permission denied'))).toBe('blocked');
    expect(classifyMicError(err('NotAllowedError', 'Permission dismissed'))).toBe('dismissed');
    expect(classifyMicError(err('NotFoundError'))).toBe('no-device');
    expect(classifyMicError(err('NotReadableError'))).toBe('busy');
    expect(classifyMicError(err('InsecureContextError'))).toBe('insecure');
    expect(classifyMicError(err('UnsupportedError'))).toBe('unsupported');
    expect(classifyMicError(new Error('???'))).toBe('unknown');
  });
});

describe('detectPlatform', () => {
  it('recognises phones and browsers', () => {
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'))
      .toEqual({ os: 'android', browser: 'chrome' });
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36'))
      .toEqual({ os: 'android', browser: 'samsung' });
    expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'))
      .toEqual({ os: 'ios', browser: 'safari' });
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0'))
      .toEqual({ os: 'windows', browser: 'edge' });
  });
});

describe('micUnblockSteps', () => {
  it('on Android, puts Chrome\'s own permission first unless the site itself is blocked', () => {
    const notBlocked = micUnblockSteps({ os: 'android', browser: 'chrome' }, { installed: true, host: 'example.app', siteState: 'prompt' });
    expect(notBlocked[0]).toMatch(/Apps → Chrome → Permissions → Microphone/);
    expect(notBlocked.join('\n')).toMatch(/Site settings → Microphone/);
    expect(notBlocked.join('\n')).toMatch(/example\.app/);
    expect(notBlocked.join('\n')).not.toMatch(/App info/); // installed app's App info only lists notifications

    const blocked = micUnblockSteps({ os: 'android', browser: 'chrome' }, { installed: true, host: 'example.app', siteState: 'denied' });
    expect(blocked[0]).toMatch(/Site settings → Microphone/);
  });

  it('tells an installed iPhone app to restart after changing the setting', () => {
    const steps = micUnblockSteps({ os: 'ios', browser: 'safari' }, { installed: true }).join('\n');
    expect(steps).toMatch(/Safari/);
    expect(steps).toMatch(/close Manager completely/);
  });

  it('always ends with a way to try again', () => {
    for (const p of [{ os: 'windows', browser: 'chrome' }, { os: 'mac', browser: 'safari' }, { os: 'other', browser: 'firefox' }]) {
      expect(micUnblockSteps(p).at(-1)).toMatch(/Try again/);
    }
  });
});
