-- Franchises, named after their first film.
SELECT fr.id, n.name AS first_film, fr.installments, fr.audience, fr.alive, fr.lastYear AS last_year
FROM franchises fr LEFT JOIN names n ON n.kind = 'film' AND n.id = fr.first
ORDER BY fr.installments DESC, fr.audience DESC;
