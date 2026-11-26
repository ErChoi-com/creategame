-- The 25 living people with the most Heat.
SELECT id, name, age, roles, round(heat) AS heat, round(prestige) AS prestige, credits, wins
FROM people_v WHERE alive AND NOT retired
ORDER BY heat DESC, prestige DESC LIMIT 25;
