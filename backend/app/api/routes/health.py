from fastapi import APIRouter
from app.db.session import check_db_connection

router = APIRouter()


@router.get("/health")
def health_check():
    """Returns the health status of the API and its dependencies."""
    db_ok = check_db_connection()
    return {
        "status": "ok" if db_ok else "degraded",
        "api": "online",
        "database": "connected" if db_ok else "unreachable",
    }
