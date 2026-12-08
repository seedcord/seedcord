-- which versions people run, last 30 days
SELECT version, COUNT(*) AS runs, COUNT(DISTINCT machine_id) AS machines
FROM runs
WHERE at > datetime('now', '-30 days')
GROUP BY version
ORDER BY runs DESC;
