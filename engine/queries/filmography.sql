-- Films a person acted in, directed or wrote. :person is a person id; without it, you.
WITH who AS (SELECT coalesce(:person, (SELECT id FROM player)) AS id)
SELECT f.year, f.title, f.stage_name AS stage, f.genre_name AS genre, c.billing_name AS part,
  f.director = who.id AS directed, f.writer = who.id AS wrote,
  round(f.critic) AS critic, round(f.audience) AS audience, round(f.gross, 1) AS gross_m
FROM who JOIN films_v f
  ON f.director = who.id OR f.writer = who.id OR f.id IN (SELECT film FROM "cast" WHERE person = who.id)
LEFT JOIN cast_v c ON c.film = f.id AND c.person = who.id
ORDER BY f.release, f.id;
