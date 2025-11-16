from dotenv import load_dotenv
import os
import psycopg2
import psycopg2.extras

# Load environment variables as early as possible
load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY")

# PostgreSQL connection settings (Render/local)
DB_HOST = os.getenv("DB_HOST")                 # e.g. dpg-XXXX.render.com or localhost
DB_NAME = os.getenv("DB_NAME")                 # e.g. gia_database
DB_USER = os.getenv("DB_USER")                 # e.g. postgres
DB_PASSWORD = os.getenv("DB_PASSWORD")         # required if server enforces password
DB_PORT = int(os.getenv("DB_PORT", "5432"))    # default 5432
DB_SSLMODE = os.getenv("DB_SSLMODE", "require")  # Render typically needs 'require'. For local without TLS use 'disable'.

def _connect_kwargs():
    """
    Build a single source of truth for psycopg2.connect kwargs.
    """
    kwargs = {
        "host": DB_HOST,
        "port": DB_PORT,
        "dbname": DB_NAME,
        "user": DB_USER,
        "password": DB_PASSWORD,
        # Keep a short timeout so failures surface quickly
        "connect_timeout": int(os.getenv("DB_CONNECT_TIMEOUT", "10")),
    }

    # sslmode only if provided; default 'require' is good for Render.
    # For local non-SSL Postgres, set DB_SSLMODE=disable in .env
    if DB_SSLMODE:
        kwargs["sslmode"] = DB_SSLMODE

    return kwargs

def get_connection():
    """
    Returns a live psycopg2 connection using consistent parameters
    and proper sslmode for Render when needed.
    """
    return psycopg2.connect(**_connect_kwargs())

def get_cursor():
    """
    Returns (connection, cursor) with RealDictCursor.
    Caller is responsible to close both conn and cursor.
    """
    conn = psycopg2.connect(**_connect_kwargs())
    cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
    return conn, cur

def fetch_all(sql, params=()):
    """
    Executes a SELECT query and returns a list of dicts.
    Example: rows = fetch_all("SELECT * FROM patients WHERE id=%s", (5,))
    """
    conn = get_connection()
    try:
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        cur.execute(sql, params)
        results = cur.fetchall()
        return [dict(row) for row in results]
    finally:
        cur.close()
        conn.close()

def execute_query(sql, params=(), commit=False):
    """
    Executes any SQL command.
    - If commit=True (INSERT/UPDATE/DELETE), commits and returns affected row count.
    - If it's a SELECT (cur.description is not None), returns list of dicts.
    - Otherwise returns None.
    """
    conn = get_connection()
    try:
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        cur.execute(sql, params)

        if commit:
            conn.commit()
            return cur.rowcount  # number of affected rows

        if cur.description:
            results = cur.fetchall()
            return [dict(row) for row in results]

        return None
    finally:
        cur.close()
        conn.close()

