import { describe, expect, it } from 'vitest';
import { compile, tokenize } from '../../../src/core/code/lang.js';
import { EXAMPLES, STARTER } from '../../../src/core/code/tasks.js';

const wrap = (loop: string, top = '') => `${top}\nvoid setup() {}\nvoid loop() {\n${loop}\n}\n`;

function err(src: string) {
  const r = compile(src);
  if (r.ok) throw new Error('expected a compile error');
  return r.error;
}

describe('tokenize', () => {
  it('skips comments and #include, expands #define', () => {
    const toks = tokenize('#include <x.h>\n#define LED 13\n/* a\nb */ x = LED; // c');
    expect(toks.map((t) => t.v)).toEqual(['x', '=', '13', ';', '']);
    expect(toks[2].line).toBe(4);
  });

  it('reads hex, binary, float and char literals', () => {
    const toks = tokenize("0x1F 0b101 2.5 1e3 'A' 10UL");
    expect(toks.slice(0, 6).map((t) => [t.n, t.f])).toEqual([
      [31, false],
      [5, false],
      [2.5, true],
      [1000, true],
      [65, false],
      [10, false],
    ]);
  });
});

describe('compile', () => {
  it('compiles the starter and every example', () => {
    expect(compile(STARTER).ok).toBe(true);
    for (const ex of EXAMPLES) {
      const r = compile(ex.code);
      expect(r.ok, `${ex.id}: ${JSON.stringify(!r.ok && r.error)}`).toBe(true);
    }
  });

  it('reports a missing semicolon on the line that needs it', () => {
    const e = err('void setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() {}');
    expect(e).toEqual({ code: 'MISSING_SEMICOLON', line: 2, args: {} });
  });

  it('reports undeclared names and unknown functions', () => {
    expect(err(wrap('  ledPin = 3;'))).toMatchObject({ code: 'UNDECLARED', args: { name: 'ledPin' } });
    expect(err(wrap('  digitalwrite(13, HIGH);'))).toMatchObject({ code: 'UNKNOWN_FUNCTION', args: { name: 'digitalwrite' } });
  });

  it('needs setup and loop', () => {
    expect(err('void loop() {}').code).toBe('NO_SETUP');
    expect(err('void setup() {}').code).toBe('NO_LOOP');
  });

  it('checks argument counts and const assignment', () => {
    expect(err(wrap('  pinMode(13);'))).toMatchObject({ code: 'ARG_COUNT', args: { name: 'pinMode' } });
    expect(err(wrap('  x = 2;', 'const int x = 1;')).code).toBe('CONST_ASSIGN');
  });

  it('rejects void values, stray break and unsupported types', () => {
    expect(err(wrap('  int a = delay(10);')).code).toBe('VOID_VALUE');
    expect(err(wrap('  break;')).code).toBe('BREAK_OUTSIDE');
    expect(err(wrap('  String s = "hi";')).code).toBe('NOT_SUPPORTED');
  });

  it('reports a missing closing brace', () => {
    expect(err('void setup() {\nvoid loop() {}').code).toBe('EXPECTED');
  });

  it('scopes for-loop variables to the loop', () => {
    expect(err(wrap('  for (int i = 0; i < 3; i++) {}\n  i = 1;')).code).toBe('UNDECLARED');
  });

  it('never throws on garbage', () => {
    for (const s of ['', '}}}', 'void', 'int x = ;', '"', '/*', 'void setup( {']) expect(compile(s).ok).toBe(false);
  });
});
