-- Studios by money in hand, with what their released films have grossed.
SELECT s.id, n.name, c.label AS kind, round(s.cash, 1) AS cash_m,
  count(f.id) AS released, round(sum(f.gross), 1) AS gross_m
FROM studios s
JOIN names n ON n.kind = 'studio' AND n.id = s.id
JOIN codes c ON c.kind = 'studio_kind' AND c.code = s.kind
LEFT JOIN films_v f ON f.studio = s.id AND f.stage_name = 'released'
GROUP BY s.id ORDER BY s.cash DESC;
