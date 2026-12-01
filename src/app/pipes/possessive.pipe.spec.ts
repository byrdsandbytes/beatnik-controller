import { toPossessive } from './possessive.pipe';

describe('toPossessive', () => {
  it("adds 's to names", () => {
    expect(toPossessive('Johnny')).toBe("Johnny's");
    expect(toPossessive('Anna')).toBe("Anna's");
  });

  it("adds 's also to names ending in s, x or z", () => {
    expect(toPossessive('Matthias')).toBe("Matthias's");
    expect(toPossessive('Alex')).toBe("Alex's");
    expect(toPossessive('Moritz')).toBe("Moritz's");
  });

  it('trims whitespace', () => {
    expect(toPossessive('  Alex ')).toBe("Alex's");
  });

  it('falls back to "Your" for empty names', () => {
    expect(toPossessive('')).toBe('Your');
    expect(toPossessive(undefined)).toBe('Your');
    expect(toPossessive('   ')).toBe('Your');
  });
});
