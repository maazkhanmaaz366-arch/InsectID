from fastapi import APIRouter, Depends, status, HTTPException, Query
from typing import Optional, List
from api.feedback import schemas
from core.database import db
from core.dependencies import get_current_user_optional, get_current_admin_user
from datetime import datetime, timezone, timedelta
import uuid

router = APIRouter()

@router.post("/", response_model=schemas.FeedbackOut, status_code=status.HTTP_201_CREATED)
async def create_feedback(
    feedback: schemas.FeedbackCreate,
    current_user: Optional[dict] = Depends(get_current_user_optional)
):
    collection = db.client.get_database().get_collection("feedback")
    
    feedback_dict = feedback.model_dump(exclude_unset=True)
    feedback_id = str(uuid.uuid4())
    feedback_dict["_id"] = feedback_id
    feedback_dict["user_id"] = current_user.get("id") if current_user else None
    feedback_dict["user_email"] = current_user.get("email") if current_user else None
    feedback_dict["status"] = "unread"
    feedback_dict["is_corrected"] = False
    now = datetime.now(timezone.utc)
    feedback_dict["created_at"] = now
    
    await collection.insert_one(feedback_dict)
    
    # Notify user that their feedback was received (if logged in)
    notif_col = db.client.get_database().get_collection("notifications")
    if current_user and current_user.get("email"):
        target_name = feedback.user_correction or feedback.predicted_insect or "system"
        await notif_col.insert_one({
            "_id": str(uuid.uuid4()),
            "user_email": current_user["email"],
            "user_id": current_user.get("id"),
            "title": "Feedback Queued for Review",
            "message": f"Thank you for submitting feedback regarding '{target_name}'. Our entomology verification team has queued it for review.",
            "type": "info",
            "link": f"/history/{feedback.history_id}" if feedback.history_id else "/history",
            "is_read": False,
            "created_at": now,
            "expires_at": now + timedelta(days=90)
        })

    # Notify admins if it's an identification feedback or rating
    users_col = db.client.get_database().get_collection("users")
    admins = await users_col.find({"role": {"$regex": "^admin$", "$options": "i"}}).to_list(100)
    
    for admin in admins:
        msg = (
            f"User suggested correction: '{feedback.predicted_insect}' → '{feedback.user_correction}'."
            if feedback.is_identification_feedback
            else f"New general user feedback submitted with rating {feedback.rating or 5}★."
        )
        await notif_col.insert_one({
            "_id": str(uuid.uuid4()),
            "user_email": admin["email"],
            "title": "New User Feedback" if not feedback.is_identification_feedback else "Pending Identification Correction",
            "message": msg,
            "type": "warning",
            "link": "/admin",
            "is_read": False,
            "created_at": now,
            "expires_at": now + timedelta(days=90)
        })

    created_feedback = await collection.find_one({"_id": feedback_id})
    created_feedback["id"] = str(created_feedback.pop("_id"))
    
    return created_feedback


@router.get("/admin/list", response_model=List[schemas.FeedbackOut], dependencies=[Depends(get_current_admin_user)])
async def get_admin_feedback(status_filter: Optional[str] = Query("all")):
    """Get feedback entries for admin review with image comparisons."""
    collection = db.client.get_database().get_collection("feedback")
    insects_col = db.client.get_database().get_collection("insects")
    
    match_stage = {}
    if status_filter == "pending":
        match_stage["status"] = "unread"
        match_stage["is_corrected"] = False
    elif status_filter == "resolved":
        match_stage["status"] = "resolved"
    elif status_filter == "rejected":
        match_stage["status"] = "rejected"
    elif status_filter == "corrections":
        match_stage["is_identification_feedback"] = True
    elif status_filter == "general":
        match_stage["is_identification_feedback"] = False
    
    cursor = collection.aggregate([
        { "$match": match_stage },
        { "$sort": { "created_at": -1 } },
        { "$lookup": {
            "from": "users",
            "let": { "search_id": "$user_id" },
            "pipeline": [
                { "$match": { "$expr": { "$eq": [ { "$toString": "$_id" }, "$$search_id" ] } } }
            ],
            "as": "user_info"
        }},
        { "$unwind": { "path": "$user_info", "preserveNullAndEmptyArrays": True } }
    ])
    
    feedbacks = []
    async for doc in cursor:
        doc["id"] = str(doc.pop("_id"))
        
        user_info = doc.pop("user_info", None)
        if user_info:
            doc["user_name"] = user_info.get("full_name") or user_info.get("name") or "User"
            doc["user_email"] = user_info.get("email", "")
            doc["user_avatar"] = user_info.get("avatar", None)
        elif doc.get("user_email"):
            doc["user_name"] = doc["user_email"].split("@")[0]
            doc["user_email"] = doc["user_email"]
            doc["user_avatar"] = None
        else:
            doc["user_name"] = "Field Visitor / Guest"
            doc["user_email"] = ""
            doc["user_avatar"] = None
            
        # Enrich with predicted insect reference image
        pred_name = doc.get("predicted_insect")
        if pred_name:
            clean_pred = pred_name.replace("_", " ").strip()
            pred_doc = await insects_col.find_one({
                "$or": [
                    {"common_name": {"$regex": f"^{clean_pred}$", "$options": "i"}},
                    {"scientific_name": {"$regex": f"^{clean_pred}$", "$options": "i"}}
                ]
            })
            if pred_doc:
                images = pred_doc.get("images", [])
                doc["predicted_image"] = images[0] if images else None
                doc["predicted_scientific_name"] = pred_doc.get("scientific_name")
                
        # Enrich with user correction reference image
        corr_name = doc.get("user_correction")
        if corr_name:
            clean_corr = corr_name.replace("_", " ").strip()
            corr_doc = await insects_col.find_one({
                "$or": [
                    {"common_name": {"$regex": f"^{clean_corr}$", "$options": "i"}},
                    {"scientific_name": {"$regex": f"^{clean_corr}$", "$options": "i"}}
                ]
            })
            if corr_doc:
                images = corr_doc.get("images", [])
                doc["correction_image"] = images[0] if images else None
                doc["correction_scientific_name"] = corr_doc.get("scientific_name")
                
        feedbacks.append(doc)
        
    return feedbacks


@router.put("/admin/{feedback_id}/correct", response_model=schemas.FeedbackOut, dependencies=[Depends(get_current_admin_user)])
async def mark_feedback_corrected(feedback_id: str):
    """Approve user correction feedback, update history, and dispatch notification."""
    collection = db.client.get_database().get_collection("feedback")
    now = datetime.now(timezone.utc)
    
    existing = await collection.find_one({"_id": feedback_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Feedback not found")
        
    await collection.update_one(
        {"_id": feedback_id},
        {"$set": {"is_corrected": True, "status": "resolved", "resolved_at": now}}
    )
    
    # 1. Update identification_history if history_id is linked
    history_id = existing.get("history_id")
    user_correction = existing.get("user_correction")
    
    if history_id and user_correction:
        history_col = db.client.get_database().get_collection("identification_history")
        insects_col = db.client.get_database().get_collection("insects")
        
        clean_name = user_correction.replace("_", " ").strip()
        matched_insect = await insects_col.find_one({
            "$or": [
                {"common_name": {"$regex": f"^{clean_name}$", "$options": "i"}},
                {"scientific_name": {"$regex": f"^{clean_name}$", "$options": "i"}}
            ]
        })
        
        update_fields = {
            "predicted_class": clean_name,
            "is_corrected": True,
            "correction_verified": True,
            "correction_date": now
        }
        
        if matched_insect:
            update_fields["danger_level"] = matched_insect.get("danger_level", "Low")
            update_fields["result.predicted_class"] = matched_insect.get("common_name", clean_name)
            update_fields["result.scientific_name"] = matched_insect.get("scientific_name", "")
            update_fields["result.danger_level"] = matched_insect.get("danger_level", "Low")
            update_fields["result.first_aid_steps"] = matched_insect.get("first_aid_steps", [])
            update_fields["result.medical_advice"] = matched_insect.get("medical_advice", "")
            
        await history_col.update_one(
            {"_id": history_id},
            {"$set": update_fields}
        )

    # 2. Dispatch in-app notification to the user who reported it
    notif_col = db.client.get_database().get_collection("notifications")
    user_email = existing.get("user_email")
    if user_email:
        await notif_col.insert_one({
            "_id": str(uuid.uuid4()),
            "user_email": user_email,
            "user_id": existing.get("user_id"),
            "title": "Correction Approved & Verified",
            "message": f"Your suggested species correction for '{existing.get('predicted_insect')}' has been approved as '{user_correction}'. Your scan record has been updated.",
            "type": "success",
            "link": f"/history/{history_id}" if history_id else "/history",
            "is_read": False,
            "created_at": now,
            "expires_at": now + timedelta(days=90)
        })

    doc = await collection.find_one({"_id": feedback_id})
    doc["id"] = str(doc.pop("_id"))
    return doc


@router.put("/admin/{feedback_id}/reject", response_model=schemas.FeedbackOut, dependencies=[Depends(get_current_admin_user)])
async def mark_feedback_rejected(feedback_id: str):
    """Reject user correction feedback and dispatch notification."""
    collection = db.client.get_database().get_collection("feedback")
    now = datetime.now(timezone.utc)
    
    existing = await collection.find_one({"_id": feedback_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Feedback not found")
        
    await collection.update_one(
        {"_id": feedback_id},
        {"$set": {"is_corrected": False, "status": "rejected", "resolved_at": now}}
    )
    
    # Notify user
    notif_col = db.client.get_database().get_collection("notifications")
    user_email = existing.get("user_email")
    if user_email:
        await notif_col.insert_one({
            "_id": str(uuid.uuid4()),
            "user_email": user_email,
            "user_id": existing.get("user_id"),
            "title": "Correction Review Concluded",
            "message": f"Your suggested correction for '{existing.get('predicted_insect')}' was reviewed by our entomology staff. The current species classification was confirmed.",
            "type": "info",
            "link": f"/history/{existing.get('history_id')}" if existing.get('history_id') else "/history",
            "is_read": False,
            "created_at": now,
            "expires_at": now + timedelta(days=90)
        })

    doc = await collection.find_one({"_id": feedback_id})
    doc["id"] = str(doc.pop("_id"))
    return doc


@router.delete("/admin/{feedback_id}", response_model=dict, dependencies=[Depends(get_current_admin_user)])
async def delete_feedback(feedback_id: str):
    """Delete a feedback entry."""
    collection = db.client.get_database().get_collection("feedback")
    res = await collection.delete_one({"_id": feedback_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Feedback not found")
    return {"message": "Feedback deleted successfully", "id": feedback_id}
