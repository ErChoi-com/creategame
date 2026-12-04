-- Every logged event about a person, in order. :person is a person id; without it, you.
-- links names the event's studios, films and franchises; data holds what has no column.
SELECT e.id, e.year, e.kind, e.links,
  r.critic, r.audience, r.gross AS gross_m, c.fee AS their_fee_m, o.fee AS offered_fee_m, s.price AS sale_price_m, e.data
FROM event_actors a JOIN events_v e ON e.id = a.event
LEFT JOIN releases r ON r.event = e.id
LEFT JOIN release_cast c ON c.event = e.id AND c.person = a.person
LEFT JOIN offers o ON o.event = e.id
LEFT JOIN franchise_sales s ON s.event = e.id
WHERE a.person = coalesce(:person, (SELECT id FROM player))
ORDER BY e.id;
