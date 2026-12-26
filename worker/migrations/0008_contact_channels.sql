UPDATE settings
SET body = json_insert(body, '$.email', '', '$.facebook', '')
WHERE tab = 'contatos';
