-- the error codes people hit most in the last 7 days
SELECT code.value AS code, COUNT(*) AS times, COUNT(DISTINCT runs.machine_id) AS machines
FROM runs, json_each(runs.error_codes) AS code
WHERE runs.at > datetime('now', '-7 days')
GROUP BY code
ORDER BY times DESC;
