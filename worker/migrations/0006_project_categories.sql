UPDATE projects
SET body = json_set(body, '$.category', CASE json_extract(body, '$.category')
  WHEN 'arquitetura' THEN 'casas'
  WHEN 'outros' THEN 'comerciais'
END)
WHERE json_extract(body, '$.category') IN ('arquitetura', 'outros');
