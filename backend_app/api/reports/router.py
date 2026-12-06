import re
from datetime import datetime, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from jose import JWTError, jwt
from pydantic import BaseModel, model_validator
from starlette.concurrency import run_in_threadpool

from core.config import settings
from core.database import db
from core.dependencies import get_current_user_optional
from core.pdf_reports import build_identification_report
from core.uploads import get_upload_path
from api.insects.services import get_insect_details

router = APIRouter()


class ReportRequest(BaseModel):
    history_id: str | None = None
    report_token: str | None = None
    selected_index: int = 0

    @model_validator(mode="after")
    def require_one_source(self):
        if bool(self.history_id) == bool(self.report_token):
            raise ValueError("Provide either history_id or report_token")
        if self.selected_index < 0:
            raise ValueError("selected_index must be zero or greater")
        return self


def _report_payload(result: dict, image_file: str, created_at=None):
    data = result.get("data", result) if isinstance(result, dict) else {}
    candidates = data.get("results", []) if isinstance(data, dict) else []
    if not isinstance(candidates, list):
        candidates = []
    if not candidates and isinstance(data, dict):
        candidates = [data]

    clean_candidates = []
    for candidate in candidates[:10]:
        if not isinstance(candidate, dict):
            continue
        clean_candidates.append({
            key: candidate.get(key)
            for key in ("insect_name", "common_name", "scientific_name", "confidence", "confidence_tier", "coarse_risk_group", "danger_level")
            if candidate.get(key) is not None
        })
    if not clean_candidates and isinstance(data, dict):
        clean_candidates.append({key: data.get(key) for key in ("insect_name", "primary_match", "scientific_name", "confidence", "coarse_risk_group", "danger_level") if data.get(key) is not None})
    return {
        "image_file": image_file,
        "candidates": clean_candidates,
        "generated_at": (created_at or datetime.now(timezone.utc)).isoformat(),
    }


async def _render_pdf_response(payload: dict, selected_index: int = 0, history_id: str | None = None) -> Response:
    candidates = payload.get("candidates", [])
    if not candidates:
        raise HTTPException(status_code=422, detail="No identification results are available for this report")
    selected = candidates[min(selected_index, len(candidates) - 1)]
    insect_name = selected.get("insect_name") or selected.get("common_name") or selected.get("primary_match")
    if not insect_name:
        raise HTTPException(status_code=422, detail="The report has no identified species")

    record = {}
    try:
        record = await get_insect_details(insect_name, db)
    except Exception:
        record = selected.get("insect_record") or {}
    if not isinstance(record, dict):
        record = {}

    # Enrich PDF record with threat profile & first-aid directives if sparse
    try:
        from api.insects.services import get_threat_profile
        from api.multi_agent.tool import get_first_aid_treatment
        threat = get_threat_profile(selected.get("scientific_name") or insect_name) or {}
        if threat and not record.get("danger_level"):
            record["danger_level"] = threat.get("danger_level")
        fa = await get_first_aid_treatment(insect_name)
        if fa:
            if fa.get("dos") and not record.get("first_aid_dos"):
                record["first_aid_dos"] = fa["dos"]
            if fa.get("donts") and not record.get("first_aid_donts"):
                record["first_aid_donts"] = fa["donts"]
            if fa.get("doctor_consultation_checklist") and not record.get("doctor_consultation_checklist"):
                record["doctor_consultation_checklist"] = fa["doctor_consultation_checklist"]
    except Exception:
        pass

    image_path = get_upload_path(payload.get("image_file"))
    image_file = image_path if image_path and image_path.is_file() else None
    confidence = selected.get("confidence")
    generated_at = payload.get("generated_at")
    if hasattr(generated_at, "isoformat"):
        generated_at = generated_at.isoformat()
    pdf_bytes = await run_in_threadpool(
        build_identification_report,
        insect_name,
        selected.get("scientific_name") or record.get("scientific_name"),
        confidence,
        selected.get("coarse_risk_group") or selected.get("danger_level") or record.get("danger_level"),
        record,
        image_file,
        generated_at,
        history_id,
    )
    safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", insect_name).strip("_")[:60] or "Identification"
    filename = f"InsectID_Report_{safe_name}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=\"{filename}\"; filename*=UTF-8''{quote(filename)}"},
    )


async def _load_history_payload(history_id: str, user_id: str) -> dict:
    database = db.client.get_database("insectid")
    history = await database.get_collection("identification_history").find_one(
        {"_id": history_id, "user_id": user_id}
    )
    if not history:
        raise HTTPException(status_code=404, detail="Saved scan not found")
    detail = await database.get_collection("identification_details").find_one(
        {"history_id": history_id, "user_id": user_id}
    )
    result = (detail or {}).get("full_result") or (detail or {}).get("result") or history.get("result") or {}
    image_file = (detail or {}).get("image_file") or history.get("image_file")
    created_at = history.get("created_at")
    return _report_payload(result, image_file, created_at)


@router.get("/identification/download")
async def download_identification_report_signed(
    token: str = Query(..., description="Short-lived signed PDF download token"),
):
    """Direct clickable GET download endpoint for Copilot chat PDF links."""
    try:
        token_data = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={"verify_aud": False},
        )
    except JWTError as exc:
        raise HTTPException(status_code=401, detail="This PDF download link has expired. Please request a new report link.") from exc

    if token_data.get("purpose") != "pdf_download":
        raise HTTPException(status_code=401, detail="Invalid PDF download token")

    history_id = token_data.get("history_id")
    user_id = token_data.get("user_id")
    if not history_id or not user_id:
        raise HTTPException(status_code=401, detail="Incomplete PDF download token")

    payload = await _load_history_payload(history_id, user_id)
    return await _render_pdf_response(payload, selected_index=0, history_id=history_id)


@router.post("/identification")
async def download_identification_report(
    request: ReportRequest,
    current_user: dict | None = Depends(get_current_user_optional),
):
    if request.history_id:
        if not current_user:
            raise HTTPException(status_code=401, detail="Sign in to download a saved scan report")
        if current_user.get("is_active") is False:
            raise HTTPException(status_code=403, detail="Your account is suspended")
        payload = await _load_history_payload(request.history_id, current_user["id"])
    else:
        try:
            token_data = jwt.decode(
                request.report_token,
                settings.JWT_SECRET_KEY,
                algorithms=[settings.JWT_ALGORITHM],
                options={"verify_aud": False},
            )
        except JWTError as exc:
            raise HTTPException(status_code=401, detail="This report link has expired. Run the identification again.") from exc
        if token_data.get("purpose") != "identification-report":
            raise HTTPException(status_code=401, detail="Invalid report link")
        payload = token_data.get("report")
        if not isinstance(payload, dict):
            raise HTTPException(status_code=401, detail="Invalid report data")

    return await _render_pdf_response(payload, selected_index=request.selected_index, history_id=request.history_id)
