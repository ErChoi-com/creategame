-- Every bid on a franchise, oldest first: sold, declined or refused. :franchise is a franchise id; without it, all of them.
SELECT s.year, s.outcome, s.franchise, s.franchise_title, s.buyer_name AS buyer, s.seller_name AS seller, round(s.price, 2) AS price_m
FROM franchise_sales_v s
WHERE s.franchise = coalesce(:franchise, s.franchise)
ORDER BY s.event;
