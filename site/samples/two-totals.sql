SELECT t.d0 AS c0, t.m0 AS c1, t.m1 AS c2
FROM (SELECT u.d0 AS d0, MAX(u.m0) AS m0, MAX(u.m1) AS m1
  FROM (SELECT j1."name" AS d0, SUM(CAST(b."salary" AS DOUBLE PRECISION)) AS m0, CAST(NULL AS NUMERIC) AS m1
    FROM "employees" AS b
    LEFT JOIN "departments" AS j1 ON j1."id" = b."department_id" AND j1."organisation_id" = $1
    WHERE b."organisation_id" = $2
    GROUP BY 1
    UNION ALL SELECT j1."name" AS d0, CAST(NULL AS DOUBLE PRECISION) AS m0, SUM(b."lines_of_code") AS m1
    FROM "productivity" AS b
    LEFT JOIN "departments" AS j1 ON j1."id" = b."department_id" AND j1."organisation_id" = $3
    WHERE b."organisation_id" = $4
    GROUP BY 1) AS u
  GROUP BY u.d0) AS t
ORDER BY c1 DESC NULLS LAST, c0 ASC NULLS LAST
LIMIT $5
