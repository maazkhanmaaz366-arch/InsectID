# InsectID Multi-Agent Architecture & Engineering Record

**Date**: November 29, 2026  
**System**: InsectID AI Autonomous Multi-Agent & Clinical Entomology Platform  
**Authors**: Antigravity AI Engineering & InsectID Core Development  

---

## 1. Executive Summary & Goals Achieved

In today's engineering sprint, we completed the unification of the AI and Multi-Agent subsystems into a single architecture. The legacy `api/ai/` module was retired, and all RAG (Retrieval-Augmented Generation), specialized clinical decision support, entomological exploration, and administrative telemetry were consolidated under a structured multi-agent architecture in `backend_app/api/multi_agent/`.

Key technical milestones achieved:
1. **Unified Module Architecture**: Single cohesive `api/multi_agent/` module with dedicated supervisor, router, graph execution engine, schema definitions, memory systems, and specialist nodes.
2. **Vision Inference Integration in Chat**: Uploading an insect photograph directly in the chat widget or copilot triggers the YOLO11 + BioCLIP-2 + Qdrant hierarchical classification pipeline and generates a comprehensive biological and clinical monograph.
3. **Multi-Tenant Security & Persistent Memory**: Conversation threads, message histories, and scan lookups are strictly tenant-isolated by `user_id`. Non-registered users are gated from conversational chat access.
4. **Adaptive Sliding Window Memory**: Sliding window conversation buffer with automated rolling summaries to control token consumption.
5. **Human-in-the-Loop (HITL) Controls**: Dangerous envenomation protocols and administrative operations produce cryptographic confirmation cards with interactive Approve/Decline actions.
6. **Dual Expandable Frontend UI**: Added floating assistant maximize/minimize toggle dialog (`Maximize2`/`Minimize2`) and full-screen dedicated Copilot workspace (`/copilot`).

---

## 2. System Architecture Diagram

```mermaid
flowchart TD
    subgraph Client ["Frontend Client (React + Vite + Tailwind)"]
        UI_Widget["Floating AIChatbot.jsx<br/>(Expandable / Modal)"]
        UI_Copilot["Full-Page CopilotPage.jsx<br/>(/copilot)"]
    end

    subgraph Gateway ["FastAPI Gateway & Auth Gate"]
        AuthMiddleware["JWT Auth Guard<br/>(Admin | RegisteredUser)"]
        APIRouter["Multi-Agent Router<br/>(/api/multi-agent)"]
    end

    subgraph SupervisorEngine ["Supervisor & Orchestrator Node"]
        Supervisor["SupervisorAgent.decide_routing()<br/>- Intent Semantics<br/>- Role Verification<br/>- Specimen Hazard Level"]
        MemoryMgr["SlidingWindowMemory<br/>+ ThreadManager (MongoDB)"]
    end

    subgraph Specialists ["Domain-Specialized Agents"]
        Agent_Clinical["🚨 Emergency Specialist Agent<br/>(First-aid DOs/DONTs, Antivenom)"]
        Agent_Biology["🧭 Biology Explorer Agent<br/>(Natural History, Ecology, Mimicry)"]
        Agent_Research["🔬 Taxonomic Researcher Agent<br/>(Cladistics, BioCLIP Latents)"]
        Agent_Admin["🛡️ Admin Specialist Agent<br/>(Telemetry, Qdrant Index, Maintenance)"]
    end

    subgraph ToolsEngine ["RAG & Execution Tools"]
        RAG_Tool["get_specimen_rag_context()"]
        Hist_Tool["user_scanned_history_lookup()"]
        Med_Tool["medication_dosage_guide()"]
        Advisory_Tool["regional_pest_advisories()"]
        Health_Tool["admin_get_system_health()"]
    end

    subgraph Persistence ["Persistence & Storage"]
        MongoDB[("MongoDB<br/>(Users, Threads, Catalog)")]
        Qdrant[("Qdrant Vector DB<br/>(39,506 BioCLIP-2 Points)")]
        VisionBackbone["YOLO11 + BioCLIP-2 ViT-L/14<br/>(Local Safetensors)"]
    end

    Client -->|REST / SSE Stream / Multipart Upload| Gateway
    Gateway --> AuthMiddleware
    AuthMiddleware --> APIRouter
    APIRouter --> SupervisorEngine
    SupervisorEngine --> MemoryMgr
    Supervisor --> Agent_Clinical
    Supervisor --> Agent_Biology
    Supervisor --> Agent_Research
    Supervisor --> Agent_Admin
    Specialists --> ToolsEngine
    ToolsEngine --> Persistence
    VisionBackbone -.-> APIRouter
```

---

## 3. Module File Layout

```
backend_app/api/multi_agent/
├── __init__.py               # Package initialization
├── schemas.py                # Pydantic models (State, Messages, HITL, Decisions)
├── router.py                 # REST (/chat, /upload-image), SSE (/stream), Threads
├── graph.py                  # Execution engine, turn persistence, sliding-window
├── supervisor.py             # Semantic orchestrator & specialist dispatch
├── tools.py                  # Grounded RAG tools (MongoDB, Qdrant, History, Meds)
├── memory.py                 # Multi-tenant thread isolation & token windowing
├── llm_engine.py             # OpenRouter client & heuristic fallback generator
├── admin_agent.py            # Admin operations & platform health diagnostics
├── biology_agent.py          # Natural history, ecology, mimicry & scan history
├── emergency_agent.py        # Clinical triage, envenomation DOs/DONTs, antivenom
└── research_agent.py         # Cladistics, taxonomy & latent embeddings
```

---

## 4. Work Completed & Bug Fixes

### A. Specimen Detection Unpacking in Image Upload
- **Problem**: When a user uploaded an image via `POST /api/multi-agent/upload-image`, the chat rendered `"Unidentified Specimen (0.0% confidence)"` and defaulted to a generic greeting.
- **Root Cause**: `services.run_hierarchical_classification()` returns data wrapped inside a `data.results[0]` dictionary. The endpoint was attempting to read top-level keys.
- **Resolution**: Unpacked `detection_result.get("data", {}).get("results", [])[0]`. Added automatic fallback to MongoDB catalog queries (`fetch_insect_details_from_db`) to hydrate species records.

### B. Broken Image Preview in Chat Bubble
- **Problem**: Uploaded images displayed broken image placeholders in chat.
- **Root Cause**: The client used `URL.createObjectURL(file)` but immediately revoked it with `URL.revokeObjectURL()` upon input clearing. Additionally, direct HTTP requests were rejecting raw IP calls.
- **Resolution**: Upgraded both `AIChatbot.jsx` and `CopilotPage.jsx` to convert files into persistent `data:image/...;base64,...` strings via `FileReader.readAsDataURL()`. Images now render cleanly regardless of input clearing.

### C. Admin System Health Diagnostic ("Failed to fetch")
- **Problem**: Asking `"show system health"` or `"what i can do is a admin"` triggered a 500 error and `"⚠️ Failed to fetch"` in the browser.
- **Root Cause**: `admin_get_system_health()` attempted `db.client.get_database("insectid")` before checking if the client was connected.
- **Resolution**:
  - Added connection checking and fallback initialization in `tools.py`.
  - Added dedicated telemetry table formatting in `llm_engine.py` to differentiate capabilities requests from live status requests.

---

## 5. Security & Multi-Tenant Guarantees

| Feature | Implementation | Guarantee |
| :--- | :--- | :--- |
| **User Authentication** | `get_current_user` JWT bearer check | Non-registered visitors cannot trigger agent execution. |
| **Thread Isolation** | `user_id` enforced in `agent_threads` queries | Users cannot read, append to, or delete threads belonging to another account. |
| **Personal Scan Privacy** | `user_scanned_history_lookup(user_id)` | Scans can only be reviewed by the account owner. |
| **Admin Privilege Gate** | `user_role == "admin"` check in Supervisor & AdminAgent | Non-admin users are blocked from executing administrative tools or viewing internal metrics. |
| **Human-in-the-Loop** | Cryptographic `action_id` verification | Dangerous procedures (e.g. emergency dispatch or database flush) require user confirmation. |

---

## 6. Verification Status

- **Frontend Build**: `npm run build` succeeds in **2.37s** with 0 errors across 2,278 transformed modules.
- **Telemetry Verification**: Admin health checks verified nominal with 96 cataloged species, 38 geographic regions, 31 clinical protocols, and 39,506 Qdrant vectors.
- **Specimen Image Flow**: Tested and confirmed with verified vision latents and formatted monographs.
