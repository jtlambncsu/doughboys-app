import { describe, expect, it } from 'vitest';
import { withoutPrivateParams } from './analytics';

describe('withoutPrivateParams', () => {
  it('drops sign-in codes but keeps everything else', () => {
    const event = withoutPrivateParams({
      type: 'pageview',
      url: 'https://www.doughboysapp.com/?code=abc123&state=xyz&q=taco',
    });
    expect(event.url).toBe('https://www.doughboysapp.com/?q=taco');
  });

  it('leaves ordinary pages alone', () => {
    const url = 'https://www.doughboysapp.com/chains/taco-bell';
    expect(withoutPrivateParams({ type: 'pageview', url }).url).toBe(url);
  });
});
