/**
 * Unit tests for utility helpers.
 */

'use strict';

const {
  detectLanguage,
  sanitisePath,
  isAllowedFileType,
  parseAiResponse,
  formatFileSize,
} = require('../src/utils/helpers');

const path = require('path');
const os   = require('os');

describe('detectLanguage()', () => {
  const cases = [
    ['App.jsx',      'javascriptreact'],
    ['index.html',   'html'],
    ['styles.css',   'css'],
    ['main.ts',      'typescript'],
    ['server.py',    'python'],
    ['README.md',    'markdown'],
    ['config.yaml',  'yaml'],
    ['Dockerfile',   'plaintext'],
    ['unknown.xyz',  'plaintext'],
  ];

  test.each(cases)('%s → %s', (file, lang) => {
    expect(detectLanguage(file)).toBe(lang);
  });
});

describe('sanitisePath()', () => {
  const root = os.tmpdir();

  it('resolves normal relative paths', () => {
    const result = sanitisePath('src/App.jsx', root);
    expect(result).toBe(path.join(root, 'src/App.jsx'));
  });

  it('strips leading slashes', () => {
    const result = sanitisePath('/index.html', root);
    expect(result).toBe(path.join(root, 'index.html'));
  });

  it('throws on path traversal', () => {
    expect(() => sanitisePath('../../etc/passwd', root)).toThrow('Path traversal detected');
  });

  it('throws on deeply nested traversal', () => {
    expect(() => sanitisePath('src/../../../etc/passwd', root)).toThrow('Path traversal detected');
  });
});

describe('isAllowedFileType()', () => {
  it('allows .html', () => expect(isAllowedFileType('index.html')).toBe(true));
  it('allows .jsx',  () => expect(isAllowedFileType('App.jsx')).toBe(true));
  it('allows .ts',   () => expect(isAllowedFileType('main.ts')).toBe(true));
  it('allows no ext (Dockerfile)', () => expect(isAllowedFileType('Dockerfile')).toBe(true));
  it('rejects .exe', () => expect(isAllowedFileType('virus.exe')).toBe(false));
  it('rejects .sh',  () => expect(isAllowedFileType('run.sh')).toBe(false));
});

describe('parseAiResponse()', () => {
  it('parses a JSON code fence', () => {
    const input = 'Sure!\n```json\n{"message":"done","files":[],"suggestions":[]}\n```';
    const result = parseAiResponse(input);
    expect(result.message).toBe('done');
    expect(result.files).toEqual([]);
  });

  it('parses a bare JSON object', () => {
    const input = '{"message":"ok","files":[{"path":"index.html","content":"<html/>","action":"create"}]}';
    const result = parseAiResponse(input);
    expect(result.files).toHaveLength(1);
    expect(result.files[0].path).toBe('index.html');
  });

  it('falls back gracefully for plain text', () => {
    const input = 'I have generated your app.';
    const result = parseAiResponse(input);
    expect(result.message).toBe(input);
    expect(result.files).toEqual([]);
  });
});

describe('formatFileSize()', () => {
  it('formats bytes', () => expect(formatFileSize(500)).toBe('500 B'));
  it('formats KB',    () => expect(formatFileSize(2048)).toBe('2.0 KB'));
  it('formats MB',    () => expect(formatFileSize(1024 * 1024 * 3.5)).toBe('3.5 MB'));
});
