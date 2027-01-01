-- The API reads the cover from projects.cover_id, including for drafts.
UPDATE projects
SET body = json_remove(body, '$.featured', '$.cover_id')
WHERE json_type(body, '$.featured') IS NOT NULL
   OR json_type(body, '$.cover_id') IS NOT NULL;

-- Cleanup now considers unreferenced uploads regardless of ready state.
DROP INDEX media_staged;
