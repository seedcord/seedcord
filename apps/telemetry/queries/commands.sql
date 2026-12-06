-- runs per command per day, last 30 days
SELECT date(at) AS day, command, COUNT(*) AS runs
FROM runs
WHERE at > datetime('now', '-30 days')
GROUP BY day, command
ORDER BY day DESC, runs DESC;
