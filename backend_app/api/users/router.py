from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Request
from pydantic import BaseModel
from typing import Optional
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from api.users import schemas, models
from api.users.models import UserRole
from core.security import get_password_hash, verify_password, create_access_token
from core.database import db
from core.uploads import MAX_AVATAR_BYTES, delete_upload_if_unreferenced, save_image_upload
from core.dependencies import get_current_user
from core.config import settings
from core.email import send_email_async
from fastapi.concurrency import run_in_threadpool
from google.oauth2 import id_token
from google.auth.transport import requests as google_requests
from datetime import datetime, timezone, timedelta
from urllib.parse import urlparse
import uuid

router = APIRouter()

def resolve_frontend_url(request: Request) -> str:
    """Use only configured frontend origins in account email links."""
    default_frontend = settings.FRONTEND_URL.strip().rstrip("/") or "http://localhost:5173"
    configured = [default_frontend]
    configured.extend(settings.CORS_ORIGINS.split(","))
    configured.extend(
        f"http://{host}:{port}"
        for host in ("localhost", "127.0.0.1")
        for port in range(5173, 5177)
    )
    allowed = {url.strip().rstrip("/") for url in configured if url and url.strip()}

    origin = request.headers.get("origin", "").rstrip("/")
    if origin in allowed:
        return origin

    referer = request.headers.get("referer")
    if referer:
        parsed = urlparse(referer)
        referer_origin = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
        if referer_origin in allowed:
            return referer_origin

    return default_frontend


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/users/login")


def render_verify_email(name: str, link: str) -> str:
    """Renders a responsive, branded HTML email for user account activation."""
    return f"""
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Verify Your InsectID Account</title>
    </head>
    <body style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;margin:0;padding:24px 12px;background-color:#f3f4f6;">
      <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(0,0,0,0.05);">
        <div style="background:#059669;padding:26px 20px;text-align:center;">
          <h1 style="color:#ffffff;margin:0;font-size:22px;letter-spacing:-0.5px;">🔬 InsectID Platform</h1>
          <p style="color:#d1fae5;margin:4px 0 0;font-size:13px;">Clinical Insect Identification & First-Aid</p>
        </div>
        <div style="padding:32px 28px;">
          <h2 style="color:#111827;font-size:18px;margin-top:0;">Verify Your Email Address</h2>
          <p style="color:#374151;font-size:14px;line-height:1.6;">Hi <strong>{name}</strong>,</p>
          <p style="color:#374151;font-size:14px;line-height:1.6;">
            Thank you for creating an account on InsectID. To activate your account and start identifying species and accessing safety toolkits, please confirm your email address.
          </p>
          <div style="text-align:center;margin:32px 0;">
            <a href="{link}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:10px;font-weight:700;font-size:15px;box-shadow:0 4px 12px rgba(5,150,105,0.25);">
              Verify Email Address
            </a>
          </div>
          <p style="color:#6b7280;font-size:13px;line-height:1.5;">
            This link is valid for <strong>24 hours</strong>. If the button above does not work, copy and paste this link into your browser:<br>
            <a href="{link}" style="color:#059669;word-break:break-all;font-size:12px;">{link}</a>
          </p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0;" />
          <p style="color:#9ca3af;font-size:12px;margin:0;line-height:1.4;">
            If you did not register for an InsectID account, you can safely ignore this message.
          </p>
        </div>
      </div>
    </body>
    </html>
    """


def render_password_reset_email(name: str, link: str) -> str:
    """Renders a responsive, branded HTML email for password recovery."""
    return f"""
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Reset Your InsectID Password</title>
    </head>
    <body style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;margin:0;padding:24px 12px;background-color:#f3f4f6;">
      <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(0,0,0,0.05);">
        <div style="background:#059669;padding:26px 20px;text-align:center;">
          <h1 style="color:#ffffff;margin:0;font-size:22px;letter-spacing:-0.5px;">🔬 InsectID Platform</h1>
          <p style="color:#d1fae5;margin:4px 0 0;font-size:13px;">Security & Account Recovery</p>
        </div>
        <div style="padding:32px 28px;">
          <h2 style="color:#111827;font-size:18px;margin-top:0;">Password Reset Request</h2>
          <p style="color:#374151;font-size:14px;line-height:1.6;">Hi <strong>{name}</strong>,</p>
          <p style="color:#374151;font-size:14px;line-height:1.6;">
            We received a request to reset your password for your InsectID account. Click the button below to choose a new password:
          </p>
          <div style="text-align:center;margin:32px 0;">
            <a href="{link}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:10px;font-weight:700;font-size:15px;box-shadow:0 4px 12px rgba(5,150,105,0.25);">
              Reset Password
            </a>
          </div>
          <p style="color:#6b7280;font-size:13px;line-height:1.5;">
            This link is valid for <strong>1 hour</strong>. If the button above does not work, copy and paste this link into your browser:<br>
            <a href="{link}" style="color:#059669;word-break:break-all;font-size:12px;">{link}</a>
          </p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0;" />
          <p style="color:#9ca3af;font-size:12px;margin:0;line-height:1.4;">
            If you did not request a password reset, please ignore this email. Your current password remains secure.
          </p>
        </div>
      </div>
    </body>
    </html>
    """


@router.post("/register", response_model=schemas.UserOut)
async def register(user: schemas.UserCreate, request: Request):
    collection = db.client.get_database().get_collection("users")
    
    existing_user = await collection.find_one({"email": user.email})
    if existing_user:
        raise HTTPException(
            status_code=400, 
            detail="An account with this email address already exists. Please sign in or reset your password."
        )
        
    hashed_password = get_password_hash(user.password)
    user_dict = user.model_dump()
    user_dict["hashed_password"] = hashed_password
    del user_dict["password"]
    
    base_username = user.email.split("@")[0]
    username = base_username
    counter = 1
    while await collection.find_one({"username": username}):
        username = f"{base_username}{counter}"
        counter += 1
    user_dict["username"] = username
    
    user_dict["is_active"] = True
    user_dict["role"] = UserRole.REGISTERED_USER
    user_dict["created_at"] = datetime.now(timezone.utc)
    user_dict["is_verified"] = False
    user_dict["_id"] = str(uuid.uuid4())
    
    new_user = await collection.insert_one(user_dict)
    created_user = await collection.find_one({"_id": new_user.inserted_id})
    created_user["id"] = created_user.pop("_id")
    
    verifications = db.client.get_database().get_collection("email_verifications")
    token = str(uuid.uuid4())
    await verifications.delete_many({"email": user.email})
    await verifications.insert_one({
        "email": user.email, 
        "token": token, 
        "created_at": datetime.now(timezone.utc),
        "expires_at": datetime.now(timezone.utc) + timedelta(hours=24)
    })
    
    frontend_url = resolve_frontend_url(request)
    verify_link = f"{frontend_url}/verify-email?token={token}"
    display_name = created_user.get("full_name") or created_user.get("username") or user.email.split("@")[0]
    html_content = render_verify_email(display_name, verify_link)
    email_sent = await run_in_threadpool(send_email_async, user.email, "Verify your InsectID Account", html_content)
    if not email_sent:
        await verifications.delete_one({"token": token})
        await collection.delete_one({"_id": created_user["id"]})
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="We couldn’t send the verification email right now. Please try again later.",
        )
    
    return created_user

@router.post("/login", response_model=schemas.Token)
async def login(form_data: OAuth2PasswordRequestForm = Depends()):
    collection = db.client.get_database().get_collection("users")
    user = await collection.find_one({"email": form_data.username})  # OAuth2 form sends email in the 'username' field
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email address or password. Please verify your details and try again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    if not user.get("hashed_password"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account is linked with Google. Please use 'Sign in with Google' to continue.",
        )
        
    if not verify_password(form_data.password, user["hashed_password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email address or password. Please verify your details and try again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    if not user.get("is_verified", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your email address has not been activated yet. Please check your inbox for the verification link, or request a fresh link.",
        )
        
    if user.get("is_active") is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been suspended by an administrator. Please contact support.",
        )
        
    access_token = create_access_token(data={"sub": user["email"]})
    return {"access_token": access_token, "token_type": "bearer"}

class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    username: Optional[str] = None

@router.get("/me", response_model=schemas.UserOut)
async def get_my_profile(current_user: dict = Depends(get_current_user)):
    return current_user

@router.put("/me", response_model=schemas.UserOut)
async def update_my_profile(
    update_data: UserUpdate,
    current_user: dict = Depends(get_current_user)
):
    collection = db.client.get_database().get_collection("users")
    
    update_dict = {k: v for k, v in update_data.model_dump().items() if v is not None}
    
    if "username" in update_dict:
        existing = await collection.find_one({"username": update_dict["username"]})
        if existing and existing.get("email") != current_user["email"]:
            raise HTTPException(status_code=400, detail="Username already taken")
            
    if update_dict:
        await collection.update_one(
            {"email": current_user["email"]},
            {"$set": update_dict}
        )
        
    updated_user = await collection.find_one({"email": current_user["email"]})
    updated_user["id"] = updated_user.pop("_id")
    return updated_user

@router.put("/me/avatar", response_model=schemas.UserOut)
async def upload_avatar(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user)
):
    collection = db.client.get_database().get_collection("users")
    
    old_avatar = current_user.get("avatar")
    safe_filename = await save_image_upload(file, f"avatar_{current_user['id']}", MAX_AVATAR_BYTES)
        
    avatar_url = f"/images/{safe_filename}"
    
    await collection.update_one(
        {"email": current_user["email"]},
        {"$set": {"avatar": avatar_url}}
    )

    if old_avatar and old_avatar != avatar_url and "default" not in old_avatar.lower():
        await delete_upload_if_unreferenced(db.client.get_database(), old_avatar)
    
    updated_user = await collection.find_one({"email": current_user["email"]})
    updated_user["id"] = updated_user.pop("_id")
    return updated_user

@router.put("/me/password", response_model=dict)
async def change_password(
    data: schemas.PasswordChange,
    current_user: dict = Depends(get_current_user)
):
    collection = db.client.get_database().get_collection("users")
    
    if not verify_password(data.current_password, current_user["hashed_password"]):
        raise HTTPException(status_code=400, detail="Incorrect current password")
        
    hashed_new_password = get_password_hash(data.new_password)
    await collection.update_one(
        {"email": current_user["email"]},
        {"$set": {"hashed_password": hashed_new_password}}
    )
    return {"message": "Password updated successfully"}

@router.post("/forgot-password", response_model=dict)
async def forgot_password(data: schemas.ForgotPassword, request: Request):
    collection = db.client.get_database().get_collection("users")
    resets_collection = db.client.get_database().get_collection("password_resets")
    
    clean_email = data.email.lower().strip()
    user = await collection.find_one({"email": clean_email})
    if user:
        # Rate-limiting check: 60-second cooldown protection against SMTP quota spam
        recent = await resets_collection.find_one({
            "email": clean_email,
            "created_at": {"$gt": datetime.now(timezone.utc) - timedelta(seconds=60)}
        })
        if recent:
            return {
                "message": "A password reset link was recently sent. Please check your inbox and spam folder, or wait a minute before requesting another."
            }

        token = str(uuid.uuid4())
        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(hours=1)
        
        await resets_collection.insert_one({
            "email": clean_email,
            "token": token,
            "created_at": now,
            "expires_at": expires_at
        })
        
        frontend_url = resolve_frontend_url(request)
        reset_link = f"{frontend_url}/reset-password?token={token}"
        display_name = user.get("full_name") or user.get("username") or clean_email.split("@")[0]
        html_content = render_password_reset_email(display_name, reset_link)
        email_sent = await run_in_threadpool(send_email_async, clean_email, "Reset your InsectID Password", html_content)
        if not email_sent:
            await resets_collection.delete_one({"token": token})
        else:
            await resets_collection.delete_many({"email": clean_email, "token": {"$ne": token}})
        
    return {"message": "If an account matches that email address and email delivery is available, instructions will arrive in your inbox. If you don’t receive them, try again later."}

@router.post("/reset-password", response_model=dict)
async def reset_password(data: schemas.ResetPassword):
    users_collection = db.client.get_database().get_collection("users")
    resets_collection = db.client.get_database().get_collection("password_resets")
    
    reset_record = await resets_collection.find_one({"token": data.token})
    
    if not reset_record:
        raise HTTPException(
            status_code=400, 
            detail="This password reset link is invalid or has already been used. Please request a new link."
        )
        
    if reset_record["expires_at"].replace(tzinfo=timezone.utc) < datetime.now(timezone.utc):
        raise HTTPException(
            status_code=400, 
            detail="This password reset link has expired for your security. Please request a fresh reset link."
        )
        
    hashed_new_password = get_password_hash(data.new_password)
    
    await users_collection.update_one(
        {"email": reset_record["email"]},
        {"$set": {"hashed_password": hashed_new_password}}
    )
    
    await resets_collection.delete_many({"email": reset_record["email"]})
    return {"message": "Your password has been successfully updated! You can now sign in with your new password."}

class VerifyEmailRequest(BaseModel):
    token: str

class ResendVerificationRequest(BaseModel):
    email: str

@router.post("/resend-verification", response_model=dict)
async def resend_verification(data: ResendVerificationRequest, request: Request):
    users_coll = db.client.get_database().get_collection("users")
    verifications_coll = db.client.get_database().get_collection("email_verifications")
    
    clean_email = data.email.lower().strip()
    user = await users_coll.find_one({"email": clean_email})
    
    # Always return a clean message to prevent account enumeration
    if user and not user.get("is_verified", False):
        # 60s cooldown protection
        recent = await verifications_coll.find_one({
            "email": clean_email,
            "created_at": {"$gt": datetime.now(timezone.utc) - timedelta(seconds=60)}
        })
        if recent:
            return {
                "message": "A verification link was recently dispatched. Please check your inbox and spam folder, or wait 60 seconds before requesting another."
            }

        token = str(uuid.uuid4())
        now = datetime.now(timezone.utc)
        await verifications_coll.insert_one({
            "email": clean_email,
            "token": token,
            "created_at": now,
            "expires_at": now + timedelta(hours=24)
        })
        
        frontend_url = resolve_frontend_url(request)
        verify_link = f"{frontend_url}/verify-email?token={token}"
        display_name = user.get("full_name") or user.get("username") or clean_email.split("@")[0]
        html_content = render_verify_email(display_name, verify_link)
        email_sent = await run_in_threadpool(send_email_async, clean_email, "Verify your InsectID Account", html_content)
        if not email_sent:
            await verifications_coll.delete_one({"token": token})
        else:
            await verifications_coll.delete_many({"email": clean_email, "token": {"$ne": token}})
        
    return {"message": "If an unverified account matches that email address and email delivery is available, an activation link will arrive in your inbox. If you don’t receive it, try again later."}

@router.get("/verify-email", response_model=dict)
async def verify_email_get(token: str):
    verifications = db.client.get_database().get_collection("email_verifications")
    users = db.client.get_database().get_collection("users")
    
    record = await verifications.find_one({"token": token})
    if not record:
        raise HTTPException(
            status_code=400, 
            detail="This verification link is invalid or has already been used. Please log in or request a new activation link."
        )
        
    if record["expires_at"].replace(tzinfo=timezone.utc) < datetime.now(timezone.utc):
        raise HTTPException(
            status_code=400, 
            detail="This verification link has expired for your security. Please request a fresh activation link."
        )
        
    await users.update_one({"email": record["email"]}, {"$set": {"is_verified": True}})
    await verifications.delete_many({"email": record["email"]})
    return {"message": "Your email address has been verified successfully! You can now log in to InsectID."}

@router.post("/verify-email", response_model=dict)
async def verify_email_post(data: VerifyEmailRequest):
    return await verify_email_get(data.token)

@router.post("/auth/google", response_model=schemas.Token)
async def google_login(data: schemas.GoogleToken):
    from google.auth.exceptions import GoogleAuthError, TransportError

    try:
        idinfo = id_token.verify_oauth2_token(data.token, google_requests.Request(), settings.GOOGLE_CLIENT_ID)
    except TransportError:
        raise HTTPException(status_code=503, detail="Unable to verify Google token right now. Please try again.")
    except (ValueError, GoogleAuthError):
        raise HTTPException(status_code=400, detail="Invalid Google token")
        
    email = idinfo.get("email")
    full_name = idinfo.get("name", "Google User")
    picture = idinfo.get("picture")
    
    if not email:
        raise HTTPException(status_code=400, detail="Google token missing email")
        
    collection = db.client.get_database().get_collection("users")
    user = await collection.find_one({"email": email})
    
    if not user:
        base_username = email.split("@")[0]
        username = base_username
        counter = 1
        while await collection.find_one({"username": username}):
            username = f"{base_username}{counter}"
            counter += 1
            
        user_dict = {
            "_id": str(uuid.uuid4()),
            "email": email,
            "full_name": full_name,
            "username": username,
            "hashed_password": "", 
            "is_active": True,
            "is_verified": True,
            "role": UserRole.REGISTERED_USER,
            "created_at": datetime.now(timezone.utc),
            "avatar": picture
        }
        await collection.insert_one(user_dict)
        user = user_dict
    else:
        updates = {}
        if not user.get("avatar") and picture:
            updates["avatar"] = picture
        if not user.get("is_verified", False):
            updates["is_verified"] = True
            
        if updates:
            await collection.update_one({"email": email}, {"$set": updates})
            user.update(updates)
            
    access_token = create_access_token(data={"sub": user["email"]})
    return {"access_token": access_token, "token_type": "bearer"}
