import { describe, expect, it } from 'vitest';
import { apiBase, cardName, describeBrowser } from '../src/util/telemetry';

describe('what the stats page is told about a machine', () => {
  it('finds the server’s web address from its game address', () => {
    expect(apiBase('wss://dropline.duckdns.org/ws')).toBe('https://dropline.duckdns.org');
    expect(apiBase('ws://localhost:8787')).toBe('http://localhost:8787');
    expect(apiBase('not a url')).toBe('');
  });

  it('names the browser and system without the whole user agent', () => {
    const win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
    expect(describeBrowser(win)).toEqual({ browser: 'Chrome 141', os: 'Windows' });
    expect(describeBrowser(`${win} Edg/141.0.0.0`)).toEqual({ browser: 'Edge 141', os: 'Windows' });
    expect(describeBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:140.0) Gecko/20100101 Firefox/140.0')).toEqual({ browser: 'Firefox 140', os: 'macOS' });
    expect(describeBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15')).toEqual({ browser: 'Safari 18', os: 'macOS' });
  });

  it('keeps only the graphics card’s own name', () => {
    expect(cardName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('NVIDIA GeForce RTX 3060');
    expect(cardName('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('Intel(R) UHD Graphics 620');
    expect(cardName('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)')).toBe('ANGLE Metal Renderer: Apple M2');
    expect(cardName('Mali-G78')).toBe('Mali-G78');
  });
});
