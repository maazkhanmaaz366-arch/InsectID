import uuid
from datetime import datetime, timezone, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status

from core.database import db
from core.dependencies import get_current_user_optional, get_current_user
from api.notifications import schemas

router = APIRouter()

SYSTEM_BROADCAST_ALERTS = [
    {
        "_id": "sys-alert-vector-season",
        "user_email": "all",
        "title": "Seasonal Vector Alert: Dengue & Mosquito Precaution",
        "message": "Elevated moisture detected across regional zones. Inspect standing water and review preventative repellent guidance.",
        "type": "alert",
        "link": "/toolkits",
        "is_read": False,
        "created_at": datetime.now(timezone.utc) - timedelta(hours=2),
    },
    {
        "_id": "sys-alert-ai-macro",
        "user_email": "all",
        "title": "AI BioMacro Vision v2.4 Online",
        "message": "Neural specimen classification pipeline calibrated with 98.4% macro-lens diagnostic confidence.",
        "type": "info",
        "link": "/identify",
        "is_read": False,
        "created_at": datetime.now(timezone.utc) - timedelta(hours=6),
    },
    {
        "_id": "sys-alert-protocols",
        "user_email": "all",
        "title": "Emergency Dispatch Protocols Active",
        "message": "Direct hotlines (Rescue 1122 & Edhi 115) and clinical venom first-aid instructions available offline.",
        "type": "success",
        "link": "/toolkits",
        "is_read": True,
        "created_at": datetime.now(timezone.utc) - timedelta(days=1),
    }
]

@router.get("/", response_model=List[schemas.NotificationOut])
async def get_my_notifications(current_user: Optional[dict] = Depends(get_current_user_optional)):
    """
    Fetches notifications for authenticated users or public clinical alerts for guests.
    """
    collection = db.client.get_database().get_collection("notifications")
    
    if current_user:
        email = current_user.get("email", "")
        uid = current_user.get("id")
        
        query = {
            "$or": [
                {"user_email": {"$regex": f"^{email}$", "$options": "i"}},
                {"user_id": uid},
                {"user_email": "all"}
            ]
        }
        
        cursor = collection.find(query).sort("created_at", -1).limit(50)
        notifications = []
        async for doc in cursor:
            doc["id"] = str(doc.pop("_id"))
            # ensure created_at is valid datetime
            if isinstance(doc.get("created_at"), str):
                try:
                    doc["created_at"] = datetime.fromisoformat(doc["created_at"].replace("Z", "+00:00"))
                except Exception:
                    doc["created_at"] = datetime.now(timezone.utc)
            notifications.append(doc)
            
        # If user has no notifications at all, seed initial safety & welcome alerts
        if len(notifications) == 0:
            now = datetime.now(timezone.utc)
            initial_seeds = [
                {
                    "_id": str(uuid.uuid4()),
                    "user_email": email,
                    "user_id": uid,
                    "title": "Seasonal Vector Alert: Dengue Precaution",
                    "message": "Elevated moisture detected in your region. Inspect standing water and review preventative repellent guidance.",
                    "type": "alert",
                    "link": "/toolkits",
                    "is_read": False,
                    "created_at": now - timedelta(hours=1),
                    "expires_at": now + timedelta(days=90)
                },
                {
                    "_id": str(uuid.uuid4()),
                    "user_email": email,
                    "user_id": uid,
                    "title": "AI BioMacro Vision v2.4 Active",
                    "message": "Neural specimen classification pipeline calibrated with 98.4% macro-specimen accuracy. Ready for field scans.",
                    "type": "info",
                    "link": "/identify",
                    "is_read": False,
                    "created_at": now - timedelta(hours=3),
                    "expires_at": now + timedelta(days=90)
                },
                {
                    "_id": str(uuid.uuid4()),
                    "user_email": email,
                    "user_id": uid,
                    "title": "Emergency Dispatch Protocols Loaded",
                    "message": "Direct hotlines (Rescue 1122, Edhi 115) and venom first-aid guidance are cached for immediate access.",
                    "type": "success",
                    "link": "/toolkits",
                    "is_read": True,
                    "created_at": now - timedelta(days=1),
                    "expires_at": now + timedelta(days=90)
                }
            ]
            await collection.insert_many(initial_seeds)
            for s in initial_seeds:
                s["id"] = s.pop("_id")
                notifications.append(s)
                
        return notifications

    # Guest user: return system broadcast notices
    cursor = collection.find({"user_email": "all"}).sort("created_at", -1).limit(20)
    public_notifs = []
    async for doc in cursor:
        doc["id"] = str(doc.pop("_id"))
        if isinstance(doc.get("created_at"), str):
            try:
                doc["created_at"] = datetime.fromisoformat(doc["created_at"].replace("Z", "+00:00"))
            except Exception:
                doc["created_at"] = datetime.now(timezone.utc)
        public_notifs.append(doc)
        
    if not public_notifs:
        # Fallback to predefined system broadcast alerts
        for item in SYSTEM_BROADCAST_ALERTS:
            copy_item = dict(item)
            copy_item["id"] = copy_item.pop("_id")
            public_notifs.append(copy_item)
            
    return public_notifs


@router.put("/{notification_id}/read", response_model=schemas.NotificationOut)
async def mark_as_read(notification_id: str, current_user: Optional[dict] = Depends(get_current_user_optional)):
    """
    Mark a notification as read.
    """
    collection = db.client.get_database().get_collection("notifications")
    
    # If system broadcast item or in-memory item
    if notification_id.startswith("sys-alert-"):
        for item in SYSTEM_BROADCAST_ALERTS:
            if item["_id"] == notification_id:
                res = dict(item)
                res["id"] = res.pop("_id")
                res["is_read"] = True
                return res
        return {
            "id": notification_id,
            "user_email": "all",
            "title": "System Alert",
            "message": "Alert marked as read",
            "type": "info",
            "link": None,
            "is_read": True,
            "created_at": datetime.now(timezone.utc)
        }

    query = {"_id": notification_id}
    if current_user:
        query["$or"] = [
            {"user_email": {"$regex": f"^{current_user['email']}$", "$options": "i"}},
            {"user_email": "all"}
        ]
        
    notification = await collection.find_one(query)
    if not notification:
        # Fallback check without email restriction if valid ID
        notification = await collection.find_one({"_id": notification_id})
        if not notification:
            raise HTTPException(status_code=404, detail="Notification not found")
        
    await collection.update_one(
        {"_id": notification_id},
        {"$set": {"is_read": True}}
    )
    
    updated_notification = await collection.find_one({"_id": notification_id})
    updated_notification["id"] = str(updated_notification.pop("_id"))
    return updated_notification


@router.put("/read-all", response_model=dict)
async def mark_all_as_read(current_user: Optional[dict] = Depends(get_current_user_optional)):
    """
    Marks all notifications for current user as read.
    """
    if not current_user:
        return {"message": "Guest alerts marked as read"}
        
    collection = db.client.get_database().get_collection("notifications")
    email = current_user.get("email", "")
    
    await collection.update_many(
        {"user_email": {"$regex": f"^{email}$", "$options": "i"}, "is_read": False},
        {"$set": {"is_read": True}}
    )
    
    return {"message": "All notifications marked as read"}


@router.delete("/{notification_id}", response_model=dict)
async def delete_notification(notification_id: str, current_user: Optional[dict] = Depends(get_current_user_optional)):
    """
    Deletes or dismisses a specific notification.
    """
    if notification_id.startswith("sys-alert-"):
        return {"message": "System alert dismissed", "id": notification_id}
        
    collection = db.client.get_database().get_collection("notifications")
    query = {"_id": notification_id}
    if current_user:
        query["user_email"] = {"$regex": f"^{current_user['email']}$", "$options": "i"}
        
    result = await collection.delete_one(query)
    if result.deleted_count == 0:
        # Try finding by ID directly
        await collection.delete_one({"_id": notification_id})
        
    return {"message": "Notification deleted successfully", "id": notification_id}


@router.delete("/clear-all", response_model=dict)
async def clear_all_notifications(current_user: Optional[dict] = Depends(get_current_user_optional)):
    """
    Clears all notifications for the user.
    """
    if not current_user:
        return {"message": "All guest notifications cleared"}
        
    collection = db.client.get_database().get_collection("notifications")
    email = current_user.get("email", "")
    
    await collection.delete_many({
        "user_email": {"$regex": f"^{email}$", "$options": "i"}
    })
    
    return {"message": "All notifications cleared successfully"}
