from sqlalchemy import inspect, text


def _ensure_column(conn, table_name: str, col_name: str, col_ddl: str):
    inspector = inspect(conn)
    if table_name not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns(table_name)}
    if col_name not in existing:
        conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_ddl}"))


def run_migrations(engine):
    """Safely add new columns to existing SQLite tables without losing data."""
    with engine.begin() as conn:
        _ensure_column(conn, "users", "monthly_budget", "REAL NOT NULL DEFAULT 0.0")

        _ensure_column(conn, "food_items", "initial_quantity", "REAL")
        _ensure_column(conn, "food_items", "mfg_date", "DATE")
        _ensure_column(conn, "food_items", "brand", "VARCHAR(120)")
        _ensure_column(conn, "food_items", "purchase_price", "REAL")
        _ensure_column(conn, "food_items", "unit_price", "REAL")
        _ensure_column(conn, "food_items", "receipt_id", "INTEGER")
        _ensure_column(conn, "food_items", "receipt_item_id", "INTEGER")
        _ensure_column(conn, "food_items", "field_sources", "TEXT")
        _ensure_column(conn, "food_items", "has_printed_expiry", "BOOLEAN NOT NULL DEFAULT 1")
        _ensure_column(conn, "food_items", "freshness_reminder_date", "DATE")
        _ensure_column(conn, "food_items", "storage_type", "VARCHAR(32) NOT NULL DEFAULT 'Room Temperature'")
