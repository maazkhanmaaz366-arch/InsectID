from pydantic_settings import BaseSettings, SettingsConfigDict
import os
import tempfile

# Ensure Ultralytics config is stored in temp directory to prevent permission issues in restricted environments
os.environ.setdefault("YOLO_CONFIG_DIR", os.path.join(tempfile.gettempdir(), "ultralytics_cfg"))
os.makedirs(os.environ["YOLO_CONFIG_DIR"], exist_ok=True)

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

class Settings(BaseSettings):
    DATABASE_URL: str
    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 43200  # 30 days
    TF_SERVING_URL: str = "http://localhost:8501"
    
    # SMTP
    SMTP_SERVER: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_FROM_NAME: str = "InsectID"
    
    # Frontend URL
    FRONTEND_URL: str = "http://localhost:5173"
    # Comma-separated exact additional browser origins (for public tunnels/deployments).
    CORS_ORIGINS: str = ""
    
    # Google Auth
    GOOGLE_CLIENT_ID: str = ""
    
    # OpenRouter, Groq & Gemini
    OPENROUTER_API_KEY: str = "your_openrouter_api_key_here"
    GROQ_API_KEY: str = ""
    GEMINI_API_KEY: str = ""

    model_config = SettingsConfigDict(
        env_file=os.path.join(ROOT_DIR, ".env"), 
        env_file_encoding="utf-8",
        extra="ignore"
    )

settings = Settings()
