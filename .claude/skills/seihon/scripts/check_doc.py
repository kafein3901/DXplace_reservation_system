#!/usr/bin/env python3
"""doc-standards 機械判定: 一括チェッカー CLI。

使い方:
  python3 check_doc.py <markdown_path> <doc_type> [--glossary <glossary_path>] [--json]

終了コード:
  0: すべての有効チェックが pass または skipped
  1: 1つ以上のチェックで deviation（逸脱）を検出
  2: 引数不正などの実行エラー
"""
import argparse
import json
import sys
from pathlib import Path

# 同ディレクトリの個別チェッカーを import できるようにする
_SCRIPT_DIR = Path(__file__).resolve().parent
if str(_SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPT_DIR))

import check_glossary
import check_headings
import check_traceability
import check_vocabulary


def run_all(md_path, doc_type, glossary_path=None):
    """全チェッカーを実行し、統合結果辞書を返す。"""
    checks = {
        "headings": check_headings.check(md_path, doc_type),
        "vocabulary": check_vocabulary.check(md_path, doc_type),
        "traceability": check_traceability.check(md_path, doc_type),
    }
    if glossary_path:
        checks["glossary"] = check_glossary.check(md_path, glossary_path)

    statuses = [c.get("status") for c in checks.values()]
    if "deviation" in statuses:
        overall = "deviation"
    elif all(s == "skipped" for s in statuses):
        overall = "skipped"
    else:
        overall = "pass"

    return {
        "path": str(md_path),
        "doc_type": doc_type,
        "status": overall,
        "checks": checks,
    }


def _format_text(result):
    lines = [f"[{result['status'].upper()}] {result['path']} ({result['doc_type']})"]
    for name, res in result["checks"].items():
        status = res.get("status", "unknown")
        detail = ""
        if name == "headings" and res.get("missing"):
            detail = f" missing={res['missing']}"
        elif name == "vocabulary" and res.get("hits"):
            terms = [h["term"] for h in res["hits"]]
            detail = f" hits={terms}"
        elif name == "traceability" and res.get("orphans"):
            elems = [f"{o['element']}(L{o['line']})" for o in res["orphans"]]
            detail = f" orphans={elems}"
        elif name == "glossary" and res.get("hits"):
            items = [f"{h['avoid']}->{h['canonical']}(L{h['line']})" for h in res["hits"]]
            detail = f" hits={items}"
        elif status == "skipped" and res.get("reason"):
            detail = f" ({res['reason']})"
        lines.append(f"  - {name}: {status}{detail}")
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="check_doc.py",
        description="工程ドキュメントに対して機械判定チェッカーを一括実行する。",
    )
    parser.add_argument("markdown_path", help="検査対象の Markdown ファイルパス")
    parser.add_argument("doc_type", help="文書種別（例: srs, design-doc, adr, glossary）")
    parser.add_argument("--glossary", default=None, help="ユビキタス言語定義（用語集）の Markdown パス")
    parser.add_argument("--json", action="store_true", dest="as_json", help="結果を JSON 形式で出力する")

    try:
        args = parser.parse_args(argv)
    except SystemExit as e:
        return 2 if e.code != 0 else 0

    result = run_all(args.markdown_path, args.doc_type, args.glossary)
    if args.as_json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(_format_text(result))
    return 1 if result["status"] == "deviation" else 0


if __name__ == "__main__":
    sys.exit(main())
