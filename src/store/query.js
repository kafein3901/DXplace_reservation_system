// SQL の結果の読み方

// 当たる行の1つ目を返す。なければ null
export function findOne(sql, query, ...bindings) {
  return sql.exec(query, ...bindings).toArray()[0] ?? null;
}
