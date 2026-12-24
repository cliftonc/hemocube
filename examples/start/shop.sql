CREATE TABLE customers (id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL, name TEXT NOT NULL, country TEXT);
CREATE TABLE orders (id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL, customer_id INTEGER NOT NULL, total INTEGER NOT NULL, ordered_at TEXT NOT NULL);
INSERT INTO customers VALUES (1, 1, 'Ada', 'UK'), (2, 1, 'Grace', 'USA'), (3, 1, 'Linus', 'Finland'), (4, 2, 'Someone else''s', 'UK');
INSERT INTO orders VALUES (1, 1, 1, 40, '2026-11-03'), (2, 1, 1, 25, '2026-11-20'), (3, 1, 2, 90, '2026-12-01'), (4, 1, 3, 15, '2026-12-09'), (5, 2, 4, 999, '2026-12-09');
