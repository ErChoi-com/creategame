-- Who a person knows, strongest feeling first. :person is a person id; without it, you.
SELECT c.other AS id, c.other_name AS name, round(c.aff) AS affection, c.shared AS films_together, c.owed, c.clash, c.last AS last_year
FROM contacts c
WHERE c.person = coalesce(:person, (SELECT id FROM player))
ORDER BY abs(c.aff) DESC, c.shared DESC;
