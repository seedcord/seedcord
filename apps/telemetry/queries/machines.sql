-- machines per week. A machine counts only after it sent on two different days. Scripted one-off ids never get there
WITH regulars AS (
    SELECT machine_id
    FROM runs
    WHERE machine_id IS NOT NULL
    GROUP BY machine_id
    HAVING COUNT(DISTINCT date(at)) >= 2
)
SELECT strftime('%Y-%W', at) AS week, COUNT(DISTINCT machine_id) AS machines
FROM runs
WHERE machine_id IN (SELECT machine_id FROM regulars)
GROUP BY week
ORDER BY week DESC;
