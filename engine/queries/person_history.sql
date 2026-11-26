-- Every logged event about a person, in order. :person is a person id; without it, you.
SELECT e.id, e.year, e.kind, e.data
FROM event_actors a JOIN events e ON e.id = a.event
WHERE a.person = coalesce(:person, (SELECT id FROM player))
ORDER BY e.id;
