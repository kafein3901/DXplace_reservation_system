// 文書とコードの参照が、実在する節と要件を指しているかを確かめる（docs/design/README.md）
// npm test の最初に動く。見つかった誤りをすべて出し、1つでもあれば失敗で終わる
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
// git が返すパスは / 区切り。Windows の node:path は \ 区切りで返し、照合できなくなる
import { dirname, join, normalize, relative } from 'node:path/posix';

const REQUIREMENTS = 'docs/requirements.md';
// `external.md#response-format` のような参照の先を探す場所。前にあるものを先に使う
const ROOTS = ['docs/design/basic', 'docs/design/detailed', 'docs/test', 'docs/guides', 'docs/design', 'docs', '.'];
// すべての節に名前を付ける文書
const NAMED = /^docs\/((requirements|glossary)\.md|guides\/|test\/|design\/(basic|detailed)\/)/;

// まだコミットしていない新しいファイルも対象にする。消したファイルは一覧に残るので除く
// .claude/skills/ は外から入れたもので、このリポジトリの文書を指さないので除く
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0')
  .filter((path) => /(\.(md|js|html|css|jsonc|yml)|^\.gitignore)$/.test(path) && !path.includes('/vendor/') && !path.startsWith('.claude/skills/') && existsSync(path));

const problems = [];
const report = (path, line, message) => problems.push(`${path}:${line} ${message}`);

// コードブロックの中は、見出しや参照として読まない。行の番号を変えないように空の行にする
function linesOf(path) {
  let fenced = false;
  return readFileSync(path, 'utf8').split(/\r?\n/).map((line) => {
    if (!path.endsWith('.md')) return line;
    const fence = /^\s*```/.test(line);
    if (fence) fenced = !fenced;
    return fence || fenced ? '' : line;
  });
}

const contents = new Map(files.map((path) => [path, linesOf(path)]));

// 節の名前（{#名前}）と要件の ID（#### USR-1 題）を集める
const sections = new Map();
const requirements = new Set();
for (const [path, lines] of contents) {
  if (!path.endsWith('.md')) continue;
  const names = new Set();
  sections.set(path, names);
  lines.forEach((line, index) => {
    if (!/^##+ /.test(line)) return;
    const requirement = path === REQUIREMENTS && line.match(/^#### ([A-Z]{3}-\d+) \S/);
    if (requirement) {
      if (requirements.has(requirement[1])) report(path, index + 1, `要件の ID が重複している：${requirement[1]}`);
      requirements.add(requirement[1]);
      return;
    }
    const name = line.match(/ \{#([a-z][a-z0-9-]*)\}$/)?.[1];
    if (!name) {
      if (NAMED.test(path)) report(path, index + 1, '見出しの末尾に節の名前 {#名前} がない');
      return;
    }
    if (names.has(name)) report(path, index + 1, `節の名前が重複している：#${name}`);
    names.add(name);
  });
}

const findDocument = (name) => ROOTS.map((root) => normalize(join(root, name))).find((path) => sections.has(path));

for (const [path, lines] of contents) {
  lines.forEach((line, index) => {
    const at = index + 1;

    // process/reservations.md#create の形
    for (const [, name, section] of line.matchAll(/((?:[\w-]+\/)*[\w-]+\.md)#([\w-]+)/g)) {
      const target = findDocument(name);
      if (!target) report(path, at, `文書がない：${name}`);
      else if (!sections.get(target).has(section)) report(path, at, `節がない：${name}#${section}`);
    }

    // 文書名か「上の」「下の」の後ろに番号だけを書いて、節を指す形。手順を指すときは「手順の 6」「#create の 6」と書く
    for (const [old] of line.matchAll(/[\w-]+\.md[`)]*[ 「の]*\d+(\.\d+)*(?![\d.]*[つ件個])|[（、。][上下]の \d+(\.\d+)*(?![\d.]*[つ件個])/g)) report(path, at, `節を番号で指している：${old}`);

    // 要件の ID
    for (const [id] of line.matchAll(/\b(?:PRE|USR|ADM|TIM|RSV|VIW|MNG|LOG|SEC|NFR|FUT|OPN)-\d+\b/g)) {
      if (!requirements.has(id)) report(path, at, `要件がない：${id}`);
    }

    if (!path.endsWith('.md')) return;

    // 同じ文書の節（#create）と、[表示](#create) のリンク。`#k=` のようなコードの中は読まない
    for (const [, section] of line.replace(/`[^`]*`/g, '').matchAll(/(?<![\w./{])#([a-z][\w-]*)/g)) {
      if (!sections.get(path).has(section)) report(path, at, `節がない：#${section}`);
    }

    // [process/reservations.md#create](../process/reservations.md) の形。表示の文書とリンクの先が違えば誤り
    for (const [, label, link] of line.matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/.test(link)) continue;
      const target = normalize(join(dirname(path), link.replace(/#.*/, '')));
      if (!existsSync(target)) report(path, at, `リンクの先がない：${link}`);
      const labeled = label.match(/^([\w/-]+\.md)#/)?.[1];
      if (labeled && findDocument(labeled) !== target) report(path, at, `表示とリンクの先が違う：${label} → ${relative('.', target)}`);
    }
  });
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  console.error(`参照の誤りが ${problems.length} 件ある`);
  process.exitCode = 1;
} else {
  console.log(`参照の誤りはない（${files.length} ファイル、要件 ${requirements.size} 項目）`);
}
