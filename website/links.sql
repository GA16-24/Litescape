SELECT substr(loads.name, 1, 10) AS week_utc,
       substr(loads.name, 12) AS entry,
       loads.n AS loads, votes.n AS votes,
       round(100.0 * votes.n / loads.n, 1) AS vote_percent
FROM counts AS loads
JOIN counts AS votes ON votes.name = loads.name || '/votes'
WHERE substr(loads.name, 12) IN ('export', 'door', 'other') AND loads.n > 0
ORDER BY week_utc, entry;
