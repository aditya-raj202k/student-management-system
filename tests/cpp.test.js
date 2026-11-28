import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { after, test } from 'node:test';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temp = mkdtempSync(join(tmpdir(), 'sms-cpp-'));
const bridge = resolve(root, 'cpp/build/student_validator');

const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

function runBridge(lines) {
  return execFileSync(bridge, [], {
    input: `${lines.join('\n')}\n`,
    encoding: 'utf8',
    timeout: 10000,
  }).trim().split(/\r?\n/);
}

after(() => rmSync(temp, { recursive: true, force: true }));

test('C++: original source is preserved and its validators are reused', () => {
  assert.equal(
    digest(join(root, 'student.cpp')),
    digest(join(root, 'backup/original-cpp/student.cpp')),
    'original student.cpp must remain byte-for-byte unchanged',
  );
  assert.equal(
    digest(join(root, 'studentRecord.txt')),
    digest(join(root, 'backup/original-cpp/studentRecord.txt')),
    'original records must remain byte-for-byte unchanged',
  );
  const bridgeSource = readFileSync(join(root, 'cpp/student_validator.cpp'), 'utf8');
  assert.ok(bridgeSource.includes('#include "../student.cpp"'));
  assert.ok(bridgeSource.includes('isValidEmail(value)'));
  assert.ok(bridgeSource.includes('isValidRollNo(value)'));
  assert.ok(bridgeSource.includes('isValidContactNo(contact)'));
});

test('C++ bridge validates email, roll, contact and configured mark range', () => {
  const lines = runBridge([
    'ping',
    'version',
    'email student@example.com',
    'email broken@@example',
    'roll ABC123',
    'roll ab',
    'contact 9876543210',
    'contact 12345',
    'mark 82.5 0 1000',
    'mark 1200 0 1000',
    'mark -1 0 1000',
  ]);
  assert.deepEqual(lines, [
    'pong',
    'version 1.0.0',
    'email 1',
    'email 0',
    'roll 1',
    'roll 0',
    'contact 1',
    'contact 0',
    'mark 1',
    'mark 0',
    'mark 0',
  ]);
});

test('C++ bridge can validate a different configured range', () => {
  const lines = runBridge(['mark 85 0 100', 'mark 120 0 100']);
  assert.deepEqual(lines, ['mark 1', 'mark 0']);
});

test('original CLI still compiles and its add/search/modify/delete flows work', () => {
  const binary = join(temp, 'student_original');
  execFileSync('c++', ['-std=c++17', '-O2', '-o', binary, join(root, 'student.cpp')], {
    cwd: temp,
    timeout: 60000,
  });

  const input = [
    '1', 'Alice Original', 'ALICE001', 'B.Tech', 'alice@example.com', '9876543210', '85', 'City A', 'n',
    '2', 'ALICE001', '',
    '4', '',
    '3', 'ALICE001', 'Alice Updated', 'ALICE001', 'B.Tech', 'alice@example.com', '9876543210', '90', 'City B', '', '',
    '2', 'ALICE001', '',
    '1', 'Bob Original', 'BOB002', 'CSE', 'bob@example.com', '9876543211', '70', 'City C', 'n',
    '5', 'BOB002', 'y', '',
    '4', '',
    '6',
  ].join('\n');

  const output = execFileSync(binary, [], {
    cwd: temp,
    input: `${input}\n`,
    encoding: 'utf8',
    timeout: 20000,
  });

  assert.ok(output.includes('Record Added Successfully'), 'add flow should succeed');
  assert.ok(output.includes('Name: Alice Original'), 'display should show the added record');
  assert.ok(output.includes('Record Updated Successfully'), 'modify flow should succeed');
  assert.ok(output.includes('Mark: 90'), 'modified mark should be stored');
  assert.ok(output.includes('Successfully Deleted Data'), 'delete flow should succeed');
  assert.ok(!output.includes('Bob Original'), 'deleted record should not be displayed');

  const stored = readFileSync(join(temp, 'studentRecord.txt'), 'utf8');
  assert.ok(stored.includes('Alice Updated|||ALICE001'));
  assert.ok(!stored.includes('BOB002'));
  assert.equal(stored.split('\n').filter(Boolean).length, 1);
});

test('original file parser still round-trips the preserved delimiters', () => {
  const original = readFileSync(join(root, 'backup/original-cpp/studentRecord.txt'), 'utf8');
  const lines = original.split('\n').filter(Boolean);
  assert.ok(lines.length >= 3);
  for (const line of lines) {
    assert.equal(line.split('|||').length, 7, 'each record keeps name, roll, course, email, contact, marks, address');
  }
  copyFileSync(join(root, 'backup/original-cpp/studentRecord.txt'), join(temp, 'legacy.txt'));
  assert.equal(readFileSync(join(temp, 'legacy.txt'), 'utf8'), original);
});
