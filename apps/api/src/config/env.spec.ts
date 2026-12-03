import { loadEnv } from './env';

const key = 'k'.repeat(32);

describe('loadEnv', () => {
  it('applies defaults', () => {
    expect(loadEnv({ API_KEY: key })).toEqual({
      PORT: 4000,
      API_KEY: key,
      DATABASE_PATH: './data/app.db',
      REDIS_URL: 'redis://localhost:6379',
    });
  });

  it('throws naming API_KEY when missing', () => {
    expect(() => loadEnv({})).toThrow(/API_KEY/);
  });

  it('throws when API_KEY shorter than 32', () => {
    expect(() => loadEnv({ API_KEY: 'short' })).toThrow(/API_KEY/);
  });
});
