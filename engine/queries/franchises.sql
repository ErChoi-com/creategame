-- Franchises, named after their first film: who owns each one, who leads it, and how often it has sold.
SELECT fr.id, n.name AS first_film,
  CASE WHEN fr.playerOwned THEN (SELECT name FROM player) ELSE (SELECT name FROM names WHERE kind = 'studio' AND id = fr.studio) END AS owner,
  (SELECT name FROM names WHERE kind = 'person' AND id = fr.lead) AS lead,
  fr.installments, fr.audience, fr.alive, fr.lastYear AS last_year,
  (SELECT count(*) FROM franchise_sales_v s WHERE s.franchise = fr.id AND s.outcome = 'sold') AS sales,
  (SELECT s.year || ': ' || s.buyer_name || ' from ' || s.seller_name || ', $' || round(s.price, 1) || 'M'
     FROM franchise_sales_v s WHERE s.franchise = fr.id AND s.outcome = 'sold' ORDER BY s.event DESC LIMIT 1) AS last_sale
FROM franchises fr LEFT JOIN names n ON n.kind = 'film' AND n.id = fr.first
ORDER BY fr.installments DESC, fr.audience DESC;
