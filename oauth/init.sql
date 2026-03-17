-- Initialize databases for app1 and app2
SELECT 'CREATE DATABASE app1_db'
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'app1_db')\gexec

SELECT 'CREATE DATABASE app2_db'
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'app2_db')\gexec
