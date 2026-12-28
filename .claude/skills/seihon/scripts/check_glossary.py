#!/usr/bin/env python3
"""doc-standards 機械判定: ユビキタス言語定義（用語集）に基づく非推奨同義語の混入検出。

使い方:
  python3 check_glossary.py <markdown_path> --glossary <glossary_path> [--context <name>]
  python3 check_glossary.py <markdown_path> <glossary_path>

fail-open: 用語集が読めない・用語定義表が無い・非推奨の同義語が0件・対象が用語集自身と
同一ファイルの場合は status=skipped で exit 0。非推奨同義語を検出したときのみ exit 1。
"""
import argparse
import json
import re
import sys
from pathlib import Path

_FENCE_RE = re.compile(r'```.*?```', re.DOTALL)
_INLINE_CODE_RE = re.compile(r'`[^`\n]+`')
_MD_LINK_TARGET_RE = re.compile(r'\]\([^)\n]+\)')
_HEADING_RE = re.compile(r'^(#{2,6})[ \t]+(.+?)[ \t]*$')
_ANY_HEADING_LINE_RE = re.compile(r'^#{1,6}[ \t]+')
_SEPARATOR_RE = re.compile(r'^\s*\|?[\s:|-]+\|[\s:|-]*$')
_SPLIT_SYNONYM_RE = re.compile(r'[、,，/／;；]+')
_ASCII_WORD_CHAR_RE = re.compile(r'[A-Za-z0-9_]')

_GLOSSARY_SECTION_KEYWORDS = ("用語定義", "用語集", "ユビキタス言語", "glossary", "ubiquitous language", "terms")
_CANONICAL_PRIORITY_GROUPS = (
    ("正名", "canonical"),
    ("用語", "term"),
)
_AVOID_PRIORITY_GROUPS = (
    ("非推奨", "禁止", "avoid", "deprecated", "do not use", "forbidden"),
    ("別名",),
)
_CONTEXT_COL_KEYWORDS = ("コンテキスト", "context", "境界")
_EMPTY_TOKENS = {"", "-", "—", "ー", "/", "n/a", "none", "なし", "無し", "ｰ", "－", "‐", "–"}


def strip_code_blocks_preserving_lines(md_text):
    """行番号を保ったままコードフェンス(``` ... ```)の中身を空行へ置換する。"""
    return _FENCE_RE.sub(lambda m: "\n" * m.group(0).count("\n"), md_text)


def _split_row(line):
    """markdown 表の1行をセル文字列のリストに分割する（エスケープ済み \\| と外枠省略表に対応）。"""
    stripped = line.strip()
    parts = re.split(r'(?<!\\)\|', stripped)
    has_leading = stripped.startswith("|")
    if has_leading and parts:
        parts = parts[1:]
    if has_leading and stripped.endswith("|") and not stripped.endswith(r"\|") and parts:
        parts = parts[:-1]
    return [p.strip().replace(r"\|", "|") for p in parts]


def _find_glossary_section_lines(md_text):
    """用語定義キーワードに一致する全 H2〜H6 節の行を連結して返す。"""
    lines = md_text.split("\n")
    collected = []
    section_level = None
    for line in lines:
        m = _HEADING_RE.match(line)
        if m is not None:
            level = len(m.group(1))
            lower_title = m.group(2).lower()
            if section_level is not None and level <= section_level:
                section_level = None
            if section_level is None and any(kw in lower_title for kw in _GLOSSARY_SECTION_KEYWORDS):
                section_level = level
                continue
        if section_level is not None:
            collected.append(line)
    return collected


def _extract_tables(lines):
    tables = []
    n = len(lines)
    i = 0
    while i < n:
        line = lines[i]
        if "|" in line and i + 1 < n and _SEPARATOR_RE.match(lines[i + 1]):
            header = _split_row(line)
            rows = []
            j = i + 2
            while j < n and "|" in lines[j]:
                if _SEPARATOR_RE.match(lines[j]):
                    break
                rows.append(_split_row(lines[j]))
                j += 1
            tables.append((header, rows))
            i = j
        else:
            i += 1
    return tables


def _select_columns(header):
    """ヘッダから (正名列, 非推奨同義語列, コンテキスト列) の各インデックスを返す。"""
    avoid_idx = None
    for group in _AVOID_PRIORITY_GROUPS:
        for idx, col in enumerate(header):
            lower = col.lower()
            if any(kw in lower for kw in group):
                avoid_idx = idx
                break
        if avoid_idx is not None:
            break

    canonical_idx = None
    for group in _CANONICAL_PRIORITY_GROUPS:
        for idx, col in enumerate(header):
            if idx == avoid_idx:
                continue
            lower = col.lower()
            if "id" in lower and "正名" not in lower and "canonical" not in lower:
                continue
            if any(kw in lower for kw in group):
                canonical_idx = idx
                break
        if canonical_idx is not None:
            break

    context_idx = None
    for idx, col in enumerate(header):
        if idx in (canonical_idx, avoid_idx):
            continue
        lower = col.lower()
        if any(kw in lower for kw in _CONTEXT_COL_KEYWORDS):
            context_idx = idx
            break

    return canonical_idx, avoid_idx, context_idx


def parse_glossary_rules(glossary_text, context=None):
    """用語集 Markdown から [{"canonical": str, "avoid": str}] の一覧を抽出する。"""
    cleaned = strip_code_blocks_preserving_lines(glossary_text)
    section_lines = _find_glossary_section_lines(cleaned)
    tables = _extract_tables(section_lines) if section_lines else []
    if not tables:
        tables = _extract_tables(cleaned.split("\n"))

    # 先に有効な正名集合を集め、別コンテキストの正名が誤って一律禁止になるのを防ぐ
    all_canonicals = set()
    raw_entries = []
    target_ctx = context.strip().lower() if context else None

    for header, rows in tables:
        canonical_idx, avoid_idx, context_idx = _select_columns(header)
        if canonical_idx is None or avoid_idx is None:
            continue
        for cells in rows:
            if canonical_idx >= len(cells) or avoid_idx >= len(cells):
                continue
            row_ctx = cells[context_idx].strip().lower() if (context_idx is not None and context_idx < len(cells)) else ""
            if target_ctx and row_ctx and target_ctx not in row_ctx:
                continue
            canonical = cells[canonical_idx].strip().strip("`")
            raw_avoid = cells[avoid_idx].strip()
            if not canonical:
                continue
            all_canonicals.add(canonical.lower())
            if raw_avoid.lower() in _EMPTY_TOKENS:
                continue
            raw_entries.append((canonical, raw_avoid))

    rules = []
    seen = set()
    for canonical, raw_avoid in raw_entries:
        for token in _SPLIT_SYNONYM_RE.split(raw_avoid):
            avoid = token.strip().strip("`").strip("「」\"'")
            if not avoid or avoid.lower() in _EMPTY_TOKENS:
                continue
            # いずれかの行で正名として定義されている語は、コンテキスト未指定時は一律禁止から外す
            if avoid.lower() == canonical.lower():
                continue
            if not target_ctx and avoid.lower() in all_canonicals:
                continue
            key = (canonical.lower(), avoid.lower())
            if key not in seen:
                seen.add(key)
                rules.append({"canonical": canonical, "avoid": avoid})
    return rules


def _compile_avoid_pattern(avoid):
    """先頭・末尾が ASCII 単語文字なら個別に単語境界を付け、日本語側は部分一致で検査する。"""
    escaped = re.escape(avoid)
    prefix = r'(?<![A-Za-z0-9_])' if _ASCII_WORD_CHAR_RE.match(avoid[0]) else ''
    suffix = r'(?![A-Za-z0-9_])' if _ASCII_WORD_CHAR_RE.match(avoid[-1]) else ''
    return re.compile(f'{prefix}{escaped}{suffix}', re.IGNORECASE)


def _mask_non_prose(line):
    """インラインコードと Markdown リンク先 URL をマスクし、コード識別子やパスへの誤爆を防ぐ。"""
    masked = _INLINE_CODE_RE.sub("", line)
    masked = _MD_LINK_TARGET_RE.sub("]()", masked)
    return masked


def find_hits(md_text, rules):
    """散文中の非推奨同義語を行番号付きで検出する（見出し・コード・リンクURLは除外）。"""
    cleaned = strip_code_blocks_preserving_lines(md_text)
    lines = cleaned.split("\n")
    compiled = [(r, _compile_avoid_pattern(r["avoid"])) for r in rules]
    hits = []
    for lineno, line in enumerate(lines, start=1):
        if not line.strip() or _ANY_HEADING_LINE_RE.match(line):
            continue
        prose_line = _mask_non_prose(line)
        for rule, pattern in compiled:
            if pattern.search(prose_line):
                hits.append({
                    "avoid": rule["avoid"],
                    "canonical": rule["canonical"],
                    "line": lineno,
                })
    return hits


def check(md_path, glossary_path, context=None):
    """md_path に対して glossary_path の非推奨同義語混入を検査する。"""
    if not glossary_path:
        return {"status": "skipped", "reason": "no glossary specified (fail-open)", "hits": []}
    target = Path(md_path)
    glossary = Path(glossary_path)
    try:
        if target.resolve() == glossary.resolve():
            return {"status": "skipped", "reason": "target is the glossary itself (fail-open)", "hits": []}
    except OSError:
        pass
    try:
        glossary_text = glossary.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as e:
        return {"status": "skipped", "reason": f"glossary read error: {e} (fail-open)", "hits": []}
    rules = parse_glossary_rules(glossary_text, context=context)
    if not rules:
        return {"status": "skipped", "reason": "no avoid terms found in glossary (fail-open)", "hits": []}
    try:
        target_text = target.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as e:
        return {"status": "skipped", "reason": f"read error: {e} (fail-open)", "hits": []}
    hits = find_hits(target_text, rules)
    return {
        "status": "deviation" if hits else "pass",
        "glossary": str(glossary),
        "rule_count": len(rules),
        "hits": hits,
    }


def main(argv):
    parser = argparse.ArgumentParser(
        prog="check_glossary.py",
        description="ユビキタス言語定義（用語集）に基づき非推奨同義語の混入を検査する。",
    )
    parser.add_argument("markdown_path", help="検査対象の Markdown ファイルパス")
    parser.add_argument("glossary_pos", nargs="?", default=None, help="用語集のパス（位置引数）")
    parser.add_argument("--glossary", dest="glossary_opt", default=None, help="用語集のパス")
    parser.add_argument("--context", default=None, help="対象コンテキスト名（任意）")
    try:
        args = parser.parse_args(argv[1:])
    except SystemExit:
        return 0  # 個別チェッカーは使い方ミスも fail-open
    glossary_path = args.glossary_opt or args.glossary_pos
    if not glossary_path:
        print("usage: check_glossary.py <markdown_path> --glossary <glossary_path>", file=sys.stderr)
        return 0
    result = check(args.markdown_path, glossary_path, context=args.context)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 1 if result["status"] == "deviation" else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
