/** A short print of something long, to tell later whether it is still the same. */
export class Print {
  private a = 7;
  private b = 11;

  add(s: string | Uint8Array): this {
    let { a, b } = this;
    const text = typeof s === 'string';
    for (let i = 0; i < s.length; i++) {
      const c = text ? s.charCodeAt(i) : s[i];
      a = (Math.imul(a, 31) + c) | 0;
      b = Math.imul(b ^ c, 0x85ebca6b);
      b ^= b >>> 13;
    }
    this.a = a;
    this.b = b;
    return this;
  }

  toString(): string {
    return (this.a >>> 0).toString(16).padStart(8, '0') + (this.b >>> 0).toString(16).padStart(8, '0');
  }
}
