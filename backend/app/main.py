from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.db import SessionLocal, migrate_db
from app.api.routes import router
from app.api.library import router as library_router
from app.core.config import ALLOWED_ORIGINS, APP_VERSION
from app.services.template_service import seed_builtin_templates

# Safely migrate existing SQLite schema and seed built-in templates
migrate_db()
with SessionLocal() as _db:
    seed_builtin_templates(_db)

app = FastAPI(
    title="Product Video Studio API",
    version=APP_VERSION,
    description="Complete local-first product promotional video production studio API",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
app.include_router(library_router)
