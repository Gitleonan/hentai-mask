import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(ROOT, 'src/scripts/prepare-build.sh');

test('.gitignore 忽略构建树、团队目录与签名材料', () => {
  const ignore = readFileSync(join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/);
  for (const pattern of ['.build/', 'dist/', '.agents/', 'key.properties', 'keystore.properties', '*.jks', '*.keystore', '*.p12']) {
    assert.equal(ignore.includes(pattern), true, `.gitignore 缺少 ${pattern}`);
  }
});

function runPrepare(buildDir, patchDir) {
  return spawnSync('bash', [SCRIPT], {
    cwd: ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      HENTAI_MASK_BUILD_DIR: buildDir,
      HENTAI_MASK_PATCH_DIR: patchDir,
    },
  });
}

test('补丁应用失败时 prepare-build.sh 以非零状态退出', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'hentai-mask-prepare-fail-'));
  try {
    const patches = join(tmp, 'patches');
    mkdirSync(patches);
    writeFileSync(
      join(patches, '0001-broken.patch'),
      '--- a/src/scripts/prepare-build.sh\n+++ b/src/scripts/prepare-build.sh\n@@ -1 +1 @@\n-这条内容不存在\n+替换\n',
    );
    const result = runPrepare(join(tmp, 'build'), patches);
    assert.notEqual(result.status, 0, '坏补丁必须导致非零退出');
    assert.match(result.stderr, /补丁应用失败/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('prepare-build.sh 可重复运行并保留已有的 key.properties', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'hentai-mask-prepare-ok-'));
  try {
    const buildDir = join(tmp, 'build');
    mkdirSync(join(buildDir, 'android'), { recursive: true });
    const sentinel = 'storeFile=/tmp/secret.jks\nstorePassword=x\nkeyAlias=test\nkeyPassword=y\n';
    writeFileSync(join(buildDir, 'android/key.properties'), sentinel);

    for (let run = 0; run < 2; run += 1) {
      const result = runPrepare(buildDir, join(ROOT, 'src/patches'));
      assert.equal(result.status, 0, `第 ${run + 1} 次准备失败：\n${result.stdout}\n${result.stderr}`);
      assert.equal(existsSync(join(buildDir, 'clients/android/app/src/main/AndroidManifest.xml')), true);
      assert.equal(readFileSync(join(buildDir, 'android/key.properties'), 'utf8'), sentinel);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
