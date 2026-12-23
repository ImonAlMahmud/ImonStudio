from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from app.core.config import DATABASE_URL, STORAGE_DIR, ensure_dirs

ensure_dirs()

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _existing_columns(conn, table: str) -> set[str]:
    rows = conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
    return {row[1] for row in rows}


def migrate_db():
    """Safely upgrade existing SQLite schema without losing any user data."""
    if not DATABASE_URL.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)
        return

    Base.metadata.create_all(bind=engine)

    additions: dict[str, list[tuple[str, str]]] = {
        "projects": [
            ("custom_width", "INTEGER"),
            ("custom_height", "INTEGER"),
            ("default_duration", "REAL DEFAULT 30.0"),
            ("thumbnail_path", "TEXT"),
            ("brand_preset_id", "VARCHAR(36)"),
            ("audio_config_json", "TEXT DEFAULT '{}'"),
            ("notes", "TEXT DEFAULT ''"),
        ],
        "scenes": [
            ("background_json", "TEXT DEFAULT '{\"type\":\"gradient\",\"color1\":\"#0f172a\",\"color2\":\"#1e293b\",\"angle\":135}'"),
            ("notes", "TEXT DEFAULT ''"),
            ("thumbnail_path", "TEXT"),
            ("transition_duration", "REAL DEFAULT 0.5"),
            ("start_time_offset", "REAL DEFAULT 0.0"),
        ],
        "assets": [
            ("display_name", "VARCHAR(255)"),
            ("thumbnail_path", "TEXT"),
            ("tags_json", "TEXT DEFAULT '[]'"),
            ("updated_at", "DATETIME"),
        ],
        "render_jobs": [
            ("engine", "VARCHAR(32) DEFAULT 'remotion'"),
            ("quality_preset", "VARCHAR(32) DEFAULT 'balanced'"),
        ],
    }

    with engine.begin() as conn:
        for table, cols in additions.items():
            existing = _existing_columns(conn, table)
            for col_name, col_def in cols:
                if col_name not in existing:
                    conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}")
        # Backfill display_name on existing assets
        conn.exec_driver_sql("UPDATE assets SET display_name = original_filename WHERE display_name IS NULL")
